## What and why

<!-- What does this change, and why? Link the issue: "Closes #123". -->

## How it was tested

- [ ] `npm run lint`
- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] Checked manually (describe: shell, role, browser/device)

## Checklist

- [ ] Role rules still hold: auditor restrictions are enforced on the server / in the database, not only hidden in the UI
- [ ] AI output still goes through a reviewable form before saving
- [ ] `supabase/schema.sql` changes (if any) are idempotent and described above
- [ ] New env vars (if any) are added to `.env.local.example` with placeholder values
- [ ] No secrets, `.env.local` contents or real personal data in the diff
- [ ] Screenshots attached for UI changes
