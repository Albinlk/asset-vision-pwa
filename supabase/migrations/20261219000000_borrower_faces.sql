-- 9. Borrowers register + opt-in face recognition at the kiosk.
-- Only 128-number face embeddings are kept (never photos), only with recorded consent, and they
-- can't be read back through the API: the kiosk asks match_borrower_faces() for the closest person.
-- Withdrawing consent (or deleting the borrower) deletes the embeddings.
create table if not exists public.borrowers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(btrim(full_name)) between 1 and 255),
  member_id text check (char_length(btrim(member_id)) between 1 and 64), -- staff or student number
  email text check (char_length(email) <= 255),
  active boolean not null default true,
  face_consent_at timestamptz,
  face_consent_by uuid references auth.users(id) on delete set null,
  face_consent_version text check (char_length(face_consent_version) <= 40),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null default auth.uid()
);

alter table public.borrowers enable row level security;
create unique index if not exists idx_borrowers_member_id on public.borrowers(lower(member_id)) where member_id is not null;

drop policy if exists "Authenticated team can read borrowers" on public.borrowers;
create policy "Authenticated team can read borrowers"
  on public.borrowers for select to authenticated using (true);

drop policy if exists "ONLY admins can add borrowers" on public.borrowers;
create policy "ONLY admins can add borrowers"
  on public.borrowers for insert to authenticated with check (public.is_admin());

drop policy if exists "ONLY admins can edit borrowers" on public.borrowers;
create policy "ONLY admins can edit borrowers"
  on public.borrowers for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "ONLY admins can delete borrowers" on public.borrowers;
create policy "ONLY admins can delete borrowers"
  on public.borrowers for delete to authenticated using (public.is_admin());

create table if not exists public.face_templates (
  id uuid primary key default gen_random_uuid(),
  borrower_id uuid not null references public.borrowers(id) on delete cascade,
  embedding real[] not null check (array_ndims(embedding) = 1 and array_length(embedding, 1) = 128),
  model text not null check (char_length(model) between 1 and 100),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null default auth.uid()
);

alter table public.face_templates enable row level security;
create index if not exists idx_face_templates_borrower on public.face_templates(borrower_id);

-- Admins may list templates (to count them) but no one can read the embedding column itself.
revoke all on public.face_templates from anon, authenticated;
grant select (id, borrower_id, model, created_at, created_by) on public.face_templates to authenticated;
grant insert (borrower_id, embedding, model) on public.face_templates to authenticated;
grant delete on public.face_templates to authenticated;

drop policy if exists "ONLY admins can list face templates" on public.face_templates;
create policy "ONLY admins can list face templates"
  on public.face_templates for select to authenticated using (public.is_admin());

drop policy if exists "ONLY admins can enrol faces" on public.face_templates;
create policy "ONLY admins can enrol faces"
  on public.face_templates for insert to authenticated with check (public.is_admin());

drop policy if exists "ONLY admins can delete face templates" on public.face_templates;
create policy "ONLY admins can delete face templates"
  on public.face_templates for delete to authenticated using (public.is_admin());

-- A face can only be enrolled for an active borrower who has consented; at most 10 per person.
create or replace function public.before_face_template_insert()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.borrowers b
    where b.id = new.borrower_id and b.active and b.face_consent_at is not null
  ) then
    raise exception 'Record the borrower''s consent before enrolling their face' using errcode = 'P0001';
  end if;
  if (select count(*) from public.face_templates t where t.borrower_id = new.borrower_id) >= 10 then
    raise exception 'This borrower already has 10 face samples; delete their face data to start again' using errcode = 'P0001';
  end if;
  new.created_by := auth.uid();
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists trg_before_face_template_insert on public.face_templates;
create trigger trg_before_face_template_insert
  before insert on public.face_templates
  for each row execute procedure public.before_face_template_insert();

-- Consent is stamped by the database (who and when), and withdrawing it deletes the face data.
create or replace function public.before_borrower_write()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
    if new.face_consent_at is not null then
      new.face_consent_at := now();
      new.face_consent_by := auth.uid();
    else
      new.face_consent_by := null;
      new.face_consent_version := null;
    end if;
    return new;
  end if;

  new.created_by := old.created_by;
  new.created_at := old.created_at;
  if new.face_consent_at is null then
    new.face_consent_by := null;
    new.face_consent_version := null;
  elsif old.face_consent_at is null then
    new.face_consent_at := now();
    new.face_consent_by := auth.uid();
  else
    new.face_consent_at := old.face_consent_at;
    new.face_consent_by := old.face_consent_by;
    new.face_consent_version := old.face_consent_version;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_before_borrower_write on public.borrowers;
create trigger trg_before_borrower_write
  before insert or update on public.borrowers
  for each row execute procedure public.before_borrower_write();

create or replace function public.after_borrower_update()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.face_consent_at is null or not new.active then
    delete from public.face_templates where borrower_id = new.id;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_after_borrower_update on public.borrowers;
create trigger trg_after_borrower_update
  after update of face_consent_at, active on public.borrowers
  for each row
  when ((old.face_consent_at is not null and new.face_consent_at is null) or (old.active and not new.active))
  execute procedure public.after_borrower_update();

-- Kiosk lookup: the borrowers whose enrolled faces are closest to one probe embedding.
-- Embeddings are unit length, so the dot product is the cosine similarity (1 = identical).
create or replace function public.match_borrower_faces(probe real[], max_results integer default 3)
returns table (borrower_id uuid, full_name text, member_id text, similarity real)
language sql
stable
security definer set search_path = public
as $$
  select b.id, b.full_name, b.member_id, max(s.sim)::real as similarity
  from public.face_templates t
  join public.borrowers b on b.id = t.borrower_id and b.active and b.face_consent_at is not null
  cross join lateral (
    select sum(e.x * p.x) as sim
    from unnest(t.embedding) with ordinality as e(x, i)
    join unnest(probe) with ordinality as p(x, i) using (i)
  ) s
  where auth.uid() is not null
    and array_ndims(probe) = 1
    and array_length(probe, 1) = 128
  group by b.id, b.full_name, b.member_id
  order by similarity desc
  limit least(greatest(coalesce(max_results, 3), 1), 10);
$$;

revoke all on function public.match_borrower_faces(real[], integer) from public, anon;
grant execute on function public.match_borrower_faces(real[], integer) to authenticated;

-- Loans remember which registered borrower it was and how they were identified.
alter table public.loans add column if not exists borrower_id uuid references public.borrowers(id) on delete set null;
alter table public.loans add column if not exists borrower_source text check (borrower_source in ('face', 'list', 'typed'));
alter table public.loans add column if not exists face_similarity real check (face_similarity between -1 and 1);
create index if not exists idx_loans_borrower on public.loans(borrower_id) where borrower_id is not null;

-- Same freeze as before, plus the new columns. borrower_id may still go to null (borrower deleted).
create or replace function public.before_loan_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.asset_id := old.asset_id;
  new.borrower := old.borrower;
  new.due_on := old.due_on;
  new.checked_out_at := old.checked_out_at;
  new.checked_out_by := old.checked_out_by;
  new.capture_image_url := old.capture_image_url;
  new.detection := old.detection;
  new.borrower_source := old.borrower_source;
  new.face_similarity := old.face_similarity;
  if new.borrower_id is not null then
    new.borrower_id := old.borrower_id;
  end if;
  return new;
end;
$$;
