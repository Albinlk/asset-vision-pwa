# Security policy

## Reporting a vulnerability

Please report security problems privately. Do **not** open a public issue, discussion or pull request.

1. Go to the repository's **Security** tab.
2. Click **Report a vulnerability** (GitHub Security Advisories).
3. Describe the problem, the affected route, component or SQL policy, and steps to reproduce.

You should get a first reply within a few days. Once a fix is ready, we will publish an advisory and credit you if you want.

## Scope

Things we especially want to hear about:

- Ways an **auditor** can read or change admin-only data (purchase prices, valuation, roles, deletes), whether through the UI, server actions, API routes, or by calling Supabase directly with the anon key (RLS or trigger gaps in `supabase/schema.sql`).
- Ways to change or delete rows in the append-only `asset_logs` table.
- Ways to reach the Gemini routes (`/api/analyze-*`) without being signed in, or to call `/api/analyze-batch` as an auditor.
- Leaks of server-only secrets to the browser.

## Keeping your deployment safe

- **Never commit `.env.local` or any real keys.** `.gitignore` ignores `.env*`; only `.env.local.example` with placeholder values is tracked.
- **Never put the Supabase `service_role` key in this app.** The app only needs the public anon key; RLS does the rest. A service-role key bypasses RLS completely and must never reach the browser or the repository.
- `GEMINI_API_KEY` is server-only. Do not rename it with a `NEXT_PUBLIC_` prefix.
- If a key is ever exposed, rotate it in the Supabase or Google AI Studio dashboard straight away; deleting the commit is not enough.
