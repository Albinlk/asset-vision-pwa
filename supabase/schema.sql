-- Extensions
create extension if not exists "pgcrypto";

-- 1. User Profiles & Role-Based Access Control
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'auditor' check (role in ('admin', 'auditor')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- First registered user automatically becomes 'admin'; subsequent users become 'auditor'
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  is_first_user boolean;
begin
  select not exists (select 1 from public.profiles) into is_first_user;

  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    case when is_first_user then 'admin' else 'auditor' end
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Fast non-recursive admin helper
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- Last-admin safeguard: the workspace can never lose its final admin through a role change
-- or a delete (including the cascade when an auth user is removed). A transaction-scoped
-- advisory lock serialises concurrent demotions, so two admins demoting each other at the
-- same moment cannot both succeed: the second waits, then sees the first one's commit.
create or replace function public.protect_last_admin()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  other_admins integer;
begin
  if old.role <> 'admin' or (tg_op = 'UPDATE' and new.role = 'admin') then
    return coalesce(new, old);
  end if;

  perform pg_advisory_xact_lock(hashtext('public.profiles:last_admin'));

  select count(*) into other_admins
  from public.profiles
  where role = 'admin' and id <> old.id;

  if other_admins = 0 then
    raise exception 'The workspace needs at least one admin. Promote someone else first.'
      using errcode = 'P0001';
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_protect_last_admin on public.profiles;
create trigger trg_protect_last_admin
  before update of role or delete on public.profiles
  for each row execute procedure public.protect_last_admin();

-- 2. Sequential Asset Tag Generator (AST-0001, AST-0002...)
create sequence if not exists public.asset_tag_seq start 1;

-- 3. Core Assets Table
create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  asset_tag text unique not null,
  name text not null,
  category text not null check (category in (
    'IT Equipment', 'Furniture', 'Tools & Machinery', 'Vehicles',
    'Appliances', 'Audio/Visual', 'Office Supplies', 'Other'
  )),
  brand text,
  model text,
  serial_number text,
  barcode text,
  condition text not null default 'Good' check (condition in ('New', 'Good', 'Fair', 'Poor', 'Retired')),
  status text not null default 'Available' check (status in ('Available', 'Assigned', 'Maintenance', 'Lost')),
  location text not null,
  assigned_to text,
  purchase_price numeric(12, 2),
  purchase_date date,
  image_url text,
  label_image_url text,
  ai_metadata jsonb,
  last_audited_at timestamptz,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.assets enable row level security;

create index if not exists idx_assets_tag on public.assets(asset_tag);
create index if not exists idx_assets_barcode on public.assets(barcode);
create index if not exists idx_assets_serial on public.assets(serial_number);
create index if not exists idx_assets_category_status on public.assets(category, status);

-- Auto-fill asset_tag if blank & maintain updated_at + protect financial columns for non-admins
create or replace function public.before_asset_write()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.asset_tag is null or btrim(new.asset_tag) = '' then
      new.asset_tag := 'AST-' || lpad(nextval('public.asset_tag_seq')::text, 4, '0');
    end if;
    if not public.is_admin() then
      new.purchase_price := null;
    end if;
  elsif tg_op = 'UPDATE' then
    new.updated_at := now();
    if not public.is_admin() then
      new.purchase_price := old.purchase_price;
      new.purchase_date := old.purchase_date;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_before_asset_write on public.assets;
create trigger trg_before_asset_write
  before insert or update on public.assets
  for each row execute procedure public.before_asset_write();

-- 4. Immutable Audit Trail Logs
create table if not exists public.asset_logs (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete cascade,
  action_type text not null check (action_type in ('CREATED', 'UPDATED', 'ASSIGNED', 'AUDITED', 'STATUS_CHANGE')),
  summary text not null,
  metadata jsonb,
  performed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.asset_logs enable row level security;
create index if not exists idx_asset_logs_asset_id on public.asset_logs(asset_id, created_at desc);

-- 5. Row Level Security Policies
drop policy if exists "Authenticated users can read profiles" on public.profiles;
create policy "Authenticated users can read profiles"
  on public.profiles for select to authenticated using (true);

drop policy if exists "Users update own name; admins manage roles" on public.profiles;
create policy "Users update own name; admins manage roles"
  on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (
    public.is_admin()
    or (id = auth.uid() and role = (select role from public.profiles where id = auth.uid()))
  );

drop policy if exists "Authenticated team can view assets" on public.assets;
create policy "Authenticated team can view assets"
  on public.assets for select to authenticated using (true);

drop policy if exists "Authenticated team can insert assets" on public.assets;
create policy "Authenticated team can insert assets"
  on public.assets for insert to authenticated
  with check (auth.uid() is not null);

drop policy if exists "Authenticated team can update assets" on public.assets;
create policy "Authenticated team can update assets"
  on public.assets for update to authenticated
  using (auth.uid() is not null);

drop policy if exists "ONLY admins can delete assets" on public.assets;
create policy "ONLY admins can delete assets"
  on public.assets for delete to authenticated
  using (public.is_admin());

drop policy if exists "Authenticated team can read audit logs" on public.asset_logs;
create policy "Authenticated team can read audit logs"
  on public.asset_logs for select to authenticated using (true);

drop policy if exists "Authenticated team can append audit logs" on public.asset_logs;
create policy "Authenticated team can append audit logs"
  on public.asset_logs for insert to authenticated
  with check (performed_by = auth.uid());

-- 6. Storage Bucket ('asset-images') & Policies
insert into storage.buckets (id, name, public)
values ('asset-images', 'asset-images', true)
on conflict (id) do nothing;

drop policy if exists "Public read access for asset images" on storage.objects;
create policy "Public read access for asset images"
  on storage.objects for select using (bucket_id = 'asset-images');

drop policy if exists "Authenticated users can upload asset images" on storage.objects;
create policy "Authenticated users can upload asset images"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'asset-images');

drop policy if exists "Admins can delete asset images" on storage.objects;
create policy "Admins can delete asset images"
  on storage.objects for delete to authenticated
  using (bucket_id = 'asset-images' and public.is_admin());

-- 7. Enable Realtime on Assets & Logs (skips tables already in the publication, so re-runs succeed)
do $$
declare
  t text;
begin
  foreach t in array array['assets', 'asset_logs'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;

-- 8. Loans (camera borrowing kiosk). One open loan per asset; returns close the row.
create table if not exists public.loans (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete cascade,
  borrower text not null check (char_length(btrim(borrower)) between 1 and 255),
  due_on date,
  checked_out_at timestamptz not null default now(),
  checked_out_by uuid references auth.users(id) on delete set null,
  returned_at timestamptz,
  returned_by uuid references auth.users(id) on delete set null,
  return_condition text check (return_condition in ('New', 'Good', 'Fair', 'Poor', 'Retired')),
  capture_image_url text,
  detection jsonb,
  notes text check (char_length(notes) <= 500)
);

alter table public.loans enable row level security;
create unique index if not exists idx_loans_one_open on public.loans(asset_id) where returned_at is null;
create index if not exists idx_loans_open on public.loans(checked_out_at desc) where returned_at is null;

drop policy if exists "Authenticated team can read loans" on public.loans;
create policy "Authenticated team can read loans"
  on public.loans for select to authenticated using (true);

drop policy if exists "Authenticated team can open loans" on public.loans;
create policy "Authenticated team can open loans"
  on public.loans for insert to authenticated
  with check (checked_out_by = auth.uid() and returned_at is null);

-- Only an open loan can be updated, and only to close it (as yourself).
drop policy if exists "Authenticated team can close open loans" on public.loans;
create policy "Authenticated team can close open loans"
  on public.loans for update to authenticated
  using (returned_at is null)
  with check (returned_at is not null and returned_by = auth.uid());

drop policy if exists "ONLY admins can delete loans" on public.loans;
create policy "ONLY admins can delete loans"
  on public.loans for delete to authenticated
  using (public.is_admin());

-- Freeze the checkout facts once written; a return may only fill the return columns.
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
  return new;
end;
$$;

drop trigger if exists trg_before_loan_update on public.loans;
create trigger trg_before_loan_update
  before update on public.loans
  for each row execute procedure public.before_loan_update();
