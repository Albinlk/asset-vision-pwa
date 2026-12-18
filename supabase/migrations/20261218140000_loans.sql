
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
