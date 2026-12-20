# Contributing

Thanks for helping out. Bug reports, fixes and small features are welcome. For anything large, open an issue first so we can agree on the approach.

## Setup

You need Node.js 22 or newer and npm.

```bash
npm install
cp .env.local.example .env.local   # PowerShell: Copy-Item .env.local.example .env.local
```

### Supabase

Use **either** a free cloud project **or** a local stack.

**Cloud project**

1. Create a project at https://supabase.com.
2. Open SQL Editor, paste all of [`supabase/schema.sql`](supabase/schema.sql) and run it. The script is safe to re-run.
3. Copy the Project URL and the `anon` public key from Project Settings → API into `.env.local`.

**Local stack** (needs Docker)

```bash
npm install            # installs the pinned Supabase CLI (devDependency)
npx supabase start     # applies supabase/migrations/ and prints the local URLs and keys
npx supabase db reset  # wipe and re-apply the migrations at any time
```

`supabase/config.jsonc` moves the local ports to 5532x (API `http://127.0.0.1:55321`, DB `55322`, Studio `http://127.0.0.1:55323`, Mailpit `http://127.0.0.1:55324`) so the stack can run beside another project on the defaults. Put the API URL and the publishable key from `npx supabase status` into `.env.local` as `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Email confirmation is off locally, so sign-up logs straight in; any auth emails land in Mailpit.

`supabase/migrations/*_schema.sql` is a copy of `supabase/schema.sql`. Keep the two in sync when you change the schema.

### Environment variables

| Variable | Used by | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | browser + server | Supabase API URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser + server | Public anon key; RLS protects the data |
| `GEMINI_API_KEY` | server only (`/api/analyze-*`) | From Google AI Studio |

Never use the Supabase `service_role` key in this app, and never commit `.env.local`. See [SECURITY.md](SECURITY.md).

## npm scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on http://localhost:3010 |
| `npm run dev:https` | Dev server over HTTPS on your LAN (for phone camera testing) |
| `npm run build` / `npm start` | Production build / serve it |
| `npm run lint` | ESLint |
| `npm run typecheck` | `next typegen` + `tsc --noEmit` |
| `npm test` | Unit tests for the pure logic in `src/lib` (Node's built-in test runner) |

## Pull requests

1. Fork the repo and create a branch from `main` (for example `fix/csv-escaping`).
2. Keep changes focused. Follow the rules in [SPEC.md](SPEC.md): AI results always go through a reviewable form, the desktop and mobile shells stay separate, both shells validate with `src/lib/validations/asset.ts`, and role checks happen on the server and in the database, not only in the UI.
3. If you change `supabase/schema.sql`, keep it idempotent (safe to re-run) and describe the change in the PR.
4. Run `npm run lint`, `npm run typecheck` and `npm test` before pushing. Add tests for new pure logic in `scripts/*.test.mjs`.
5. Open the PR against `main` and fill in the template. Screenshots help for UI changes.

By contributing you agree that your contributions are licensed under the [MIT License](LICENSE) and that you will follow the [Code of Conduct](CODE_OF_CONDUCT.md).
