-- 10. Keep internal functions off the public API (Supabase security advisor 0028/0029).
-- Trigger functions are never meant to be called over the API; triggers still fire without EXECUTE.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.protect_last_admin() from public, anon, authenticated;
revoke execute on function public.before_asset_write() from public, anon, authenticated;
revoke execute on function public.after_borrower_update() from public, anon, authenticated;
-- is_admin() is used by RLS policies for signed-in users only.
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
