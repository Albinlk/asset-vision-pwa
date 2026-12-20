# AssetVision Inventory

[![CI](https://github.com/Albinlk/asset-vision-pwa/actions/workflows/ci.yml/badge.svg)](https://github.com/Albinlk/asset-vision-pwa/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Asset and inventory tracking with a Next.js desktop dashboard, a mobile PWA, and Gemini Vision photo-to-form capture, on Supabase.

One Next.js 16 app with two interfaces over the same Supabase data.

## Features

- **Desktop dashboard** (`/dashboard`): KPIs and charts, live activity feed, inventory table with CSV export, AI "Add asset" dialog, admin batch photo import, QR sticker print studio, and team role management.
- **Mobile PWA** (`/m`): installable app with a bottom tab bar, an "Active Field Location", camera "Snap-to-Fill" with Gemini Vision, and a live QR / barcode floor auditor.
- **Human-in-the-loop AI**: Gemini results only pre-fill a form, with confidence hints and "verify this field" warnings. Nothing is saved until a person confirms it.
- **Audit trail**: every create, audit, assignment and status change is written to an append-only log.

## Tech stack

- Next.js 16 (App Router, React 19, TypeScript), Tailwind CSS 4, shadcn/ui (Base UI), Lucide icons, Recharts
- Supabase: Postgres with RLS and triggers, Auth, Storage, Realtime (`@supabase/ssr`, `@supabase/supabase-js`)
- Google Gemini via `@google/genai` with JSON-schema structured output
- React Hook Form + Zod, `browser-image-compression`, `qrcode.react`, `@yudiel/react-qr-scanner`
- PWA: native `src/app/manifest.ts` plus a minimal `public/sw.js`

## Roles

There are two roles: **Admin** and **Field Auditor** (`admin` / `auditor` in the database).

- The first account in a new database becomes Admin; everyone after that joins as Field Auditor. Admins can promote or demote people under **Team & Roles**, but the last admin can't be demoted or deleted.
- **Admins** can do everything: see purchase prices and portfolio valuation, export CSV, delete assets, run batch photo import, and manage roles.
- **Field Auditors** can add, edit, audit, assign and flag assets, but never see purchase prices, valuation, CSV export, delete, batch scan or team management, and can't change purchase price or date.

The database enforces the write rules (deletes, role changes, purchase price/date changes, append-only logs, last-admin guard) with RLS and triggers, so hiding them in the UI is not the only protection. Hiding prices from auditors is done in the server data layer (`src/lib/data/assets.ts`); the `assets` table itself is readable by any signed-in user.

The full spec is in [SPEC.md](SPEC.md).

## Quick start

```bash
npm install
cp .env.local.example .env.local      # then fill in the three values (see Setup step 2)
# In your Supabase project's SQL Editor, run all of supabase/schema.sql (see Setup step 3)
npm run dev                           # http://localhost:3010; the first sign-up becomes Admin
```

For a local Supabase stack instead of a cloud project, see [CONTRIBUTING.md](CONTRIBUTING.md#supabase).

## Prerequisites

- Node.js 22 or newer (built with Node 26, npm 11)
- A Supabase project (free tier works)
- A Google Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey)

### Known npm issue: `--allow-scripts is not allowed in project-scoped installs`

If your user `~/.npmrc` contains an `allow-scripts=` line, npm 11.17+ refuses any `npm install <package>` inside a project (a plain `npm install` still works). You can fix it in either of these ways:

- remove that line from `~/.npmrc`, or
- run one-off installs with a temporary user config that leaves the line out:

```powershell
Get-Content $HOME\.npmrc | Where-Object { $_ -notmatch '^allow-scripts' } | Set-Content $env:TEMP\npmrc-noallow
$env:npm_config_userconfig = "$env:TEMP\npmrc-noallow"; npm install <package>
```

## Setup

1. **Install dependencies**

   ```powershell
   npm install
   ```

2. **Environment.** Copy the example file and fill it in. Never commit `.env.local`.

   ```powershell
   Copy-Item .env.local.example .env.local
   ```

   | Variable | Where to find it |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API → Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Project Settings → API → `anon` public key |
   | `GEMINI_API_KEY` | Google AI Studio. Server-only, never sent to the browser |

   Without these the app still runs: every page redirects to `/login`, which explains what is missing, and the AI routes return a JSON 500 error.

3. **Create the database.** In Supabase → SQL Editor, paste all of [`supabase/schema.sql`](supabase/schema.sql) and run it. It creates:
   - `profiles` (with the first-user-is-admin trigger)
   - `assets` (auto `AST-0001` tags; auditors can't change prices)
   - `asset_logs` (append-only audit trail)
   - RLS policies
   - the public `asset-images` storage bucket
   - Realtime on `assets` and `asset_logs`
   - a safeguard trigger that blocks demoting or deleting the **last admin**

   The script is safe to re-run.

4. **Auth settings (optional).** By default Supabase requires email confirmation, so after signing up you'll see "Check your email". For local testing you can turn it off under Authentication → Sign In / Providers → Email → *Confirm email*.

5. **Bootstrap the first Admin.** Run `npm run dev`, open http://localhost:3010, and sign up. The **first** account becomes Admin. Ask teammates to sign up afterwards (they join as Field Auditors), then promote anyone you need under **Team & Roles**.

## Testing on a phone (camera needs HTTPS)

Browsers only allow camera access on `https://` or `http://localhost`. To test the scanner and Snap-to-Fill on a real phone:

```powershell
npm run dev:https
```

This runs `next dev --experimental-https --hostname 0.0.0.0`. It creates a self-signed certificate (using mkcert) and serves `https://<your-PC-LAN-IP>:3000` to devices on the same Wi-Fi. The certificate is only trusted on this PC, so:

- **Android Chrome:** open the LAN URL and accept the certificate warning ("Advanced → Proceed").
- **iPhone Safari:** self-signed LAN certificates are hard to trust on iOS. The easiest route is an HTTPS tunnel to your dev server, for example `cloudflared tunnel --url http://localhost:3010`, then open the tunnel URL on the phone. Add that URL to Supabase → Authentication → URL Configuration if you use email links.
- Allow port 3000 through the Windows firewall if the phone can't connect.

To install the PWA, open `/m`. Android shows an **Install AssetVision App** banner; on iOS, tap **Share → Add to Home Screen**. The service worker (`public/sw.js`) only registers in production builds, so run `npm run build` then `npm start` to test installation.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on http://localhost:3010 |
| `npm run dev:https` | Dev server over HTTPS on your LAN (phone camera testing) |
| `npm run build` / `npm start` | Production build / serve it |
| `npm run typecheck` | `next typegen` + `tsc --noEmit` (Next 16 route types must be generated first) |
| `npm run lint` | ESLint |
| `npm test` | Unit tests for pure logic (Node's built-in runner, no extra deps): search/filters, CSV escaping, dashboard stats, last-admin guard, batch import mapping, scan matching incl. QR URL parsing, audit/assign/maintenance logs, location storage |

`node scripts/generate-icons.mjs` regenerates the PWA icons in `public/icons/` and `src/app/favicon.ico`.

## Where things live

| Path | Role |
|---|---|
| `src/proxy.ts` | Next 16 proxy (formerly `middleware.ts`): refreshes the Supabase session, protects `/dashboard` and `/m`, sends phones to `/m` and desktops/tablets to `/dashboard` (a `preferred_shell` cookie overrides this) |
| `src/lib/ai/gemini.ts` | **`GEMINI_MODEL = "gemini-3.8-flash"`**, the only place the model id lives, plus the structured-output call and request/error handling |
| `src/app/api/analyze-asset`, `analyze-batch` | Gemini Vision routes (batch is admin-only, 403 for auditors) |
| `src/app/(desktop)/dashboard/actions.ts`, `src/app/(mobile)/m/actions.ts` | Server actions; each checks the role server-side and validates with Zod |
| `src/lib/data/assets.ts` | Typed Supabase reads (prices stripped for auditors) |
| `src/lib/assets/*`, `src/lib/scan.ts`, `src/lib/location.ts`, `src/lib/team.ts` | Pure, unit-tested logic |
| `src/lib/validations/asset.ts` | Shared Zod schemas and enums used by both shells and the AI routes |
| `supabase/schema.sql` | Complete database, RLS, triggers, storage and Realtime setup |

## Manual test checklist (once keys exist)

| # | Check | Pass condition |
|---|---|---|
| 1 | Sign up first account | Lands on `/dashboard` with an **Admin** badge |
| 2 | Sign up a second account (another browser) | Joins as **Field Auditor**; no price column, valuation, CSV, delete, Batch Scan or Team links |
| 3 | Auditor opens `/dashboard/team` or `/dashboard/batch-scan` by URL | Redirected to `/dashboard` |
| 4 | Admin: Add asset with two photos → Extract with AI | Form pre-filled, sparkles on AI fields, amber on `fields_to_verify`; Save creates `AST-0001` with both photos |
| 5 | Phone: `/m/snap` → camera → label close-up → Analyze → Confirm | Asset saved with the Active Field Location; phone vibrates; "Snap next item in this room" restarts |
| 6 | Desktop overview open while step 5 runs | New entry appears in Live field activity with a toast |
| 7 | Print QR sheet, scan a sticker with the phone's camera app | Opens `/m/audit?asset=…` with the asset drawer |
| 8 | In `/m/audit`: scan a sticker → Verify audit here | Toast, drawer closes; asset `last_audited_at` set; location moved if your active room differs; AUDITED in the audit trail |
| 9 | Scan an unknown product barcode | "Unregistered barcode" → Snap photo → barcode pre-filled on the form |
| 10 | Assign / Flag maintenance from the scan drawer | ASSIGNED / STATUS_CHANGE entries in the asset's audit trail |
| 11 | Admin demotes themselves while they are the only admin | Refused with "The workspace needs at least one admin…" |
| 12 | Admin batch scan of a desk photo → import selected | Selected rows created at the shared location with CREATED logs |
| 13 | Export filtered CSV, open in Excel | Accents intact; cells starting with `=` show as text |
| 14 | Android: open `/m` in Chrome (production build) | Install banner appears; installing opens full-screen at `/m` |

## Camera borrowing kiosk (optional)

`/dashboard/kiosk` (**Borrow & Return**) lets someone hold an item up to a camera to borrow or return it.
YOLO recognises the item type, the app's printed QR sticker identifies the exact asset, and a person
confirms before the loan is written to the `loans` table and the asset becomes Assigned.

1. Apply the schema again (`npx supabase db reset`, or run `supabase/migrations/20261218140000_loans.sql`).
2. Start the detector: see [`vision-service/README.md`](vision-service/README.md) (Docker, port 8000).
3. Camera: set up the Raspberry Pi Zero W per [`camera-pi/README.md`](camera-pi/README.md) and set
   `CAMERA_URL` in `.env.local`, or choose **This device's webcam** on the kiosk page to test without it.

The detector uses Ultralytics YOLO (AGPL-3.0) as a separate service; see its README.

### Face ID for borrowers (optional)

The kiosk can also recognise **who** is borrowing, so they don't have to find their name.

1. Apply `supabase/migrations/20261219000000_borrower_faces.sql` (or `npx supabase db reset`). It adds
   `borrowers`, `face_templates` and three columns on `loans`.
2. Rebuild the vision service image (`docker build -t asset-vision-detector .` in `vision-service/`); it
   downloads two small OpenCV face models (YuNet, MIT; SFace, Apache-2.0).
3. As an admin, open **Borrowers & Face ID**, add people, then **Set up face ID**: read the consent text with
   the person, tick their agreement, record it, and take 3 webcam samples.
4. At the kiosk the person looks at the camera while holding the item. A confident match preselects their
   name; a weaker one asks "That's me?"; no match means they pick their name or type it. Nothing is saved
   until someone presses **Confirm borrow**.

How face data is handled (Malaysia's PDPA treats it as sensitive personal data):

- Face ID is opt-in per person, with consent recorded (who recorded it, when, and the wording version).
  The database refuses face samples for anyone without consent.
- Only 128-number face templates are stored, never photos. Enrolment photos are discarded after the
  template is made. Nobody can read templates back through the API; the kiosk only asks the database
  `match_borrower_faces()` for the closest people.
- **Delete face data**, **Deactivate** or **Delete** on the Borrowers page removes the templates at once.
- Kiosk photos kept with loans now have every face pixelated (when the face service is running).
- Everything runs on your own machine; no face data goes to any cloud service.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for local setup (cloud or local Supabase), scripts and the PR checklist, and follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Security

Please report vulnerabilities privately through GitHub Security Advisories (**Security → Report a vulnerability**), not in public issues. Never commit `.env.local` or a Supabase `service_role` key. Details in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 ALK. Third-party components and their licenses are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
