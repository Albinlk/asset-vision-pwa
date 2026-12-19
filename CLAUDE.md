# Project: Dual-Shell AI Asset & Inventory System (Next.js Desktop + Mobile PWA + RBAC)

## Core Concept
A single Next.js (App Router, TypeScript) codebase inside `asset-vision-pwa` serving two distinct user interfaces with Role-Based Access Control (`admin` vs. `auditor`):
1. Desktop Admin System (`/dashboard/*`): Wide sidebar layout with executive analytics, Realtime activity feed, dense CRUD data tables, multi-item photo import, CSV export, printable QR asset sticker sheets, and Team Role Management.
2. Standalone Mobile PWA (`/m/*`): App-like mobile shell with fixed bottom navigation, rear-camera "Snap-to-Fill" Vision AI capture (overall item shot + optional serial sticker shot), live QR/barcode floor auditing, haptic vibration, and native-style bottom drawers (`vaul` / shadcn Drawer).

## Folder Architecture
src/
├── app/
│   ├── manifest.ts                  # Native Next.js PWA manifest (start_url: "/m")
│   ├── (auth)/login/page.tsx        # Shared login/signup (redirects by device type)
│   ├── (desktop)/                   # DESKTOP SHELL (Sidebar + wide tables + charts)
│   │   ├── layout.tsx
│   │   └── dashboard/
│   │       ├── page.tsx             # Realtime KPIs, charts & live scan feed
│   │       ├── inventory/page.tsx   # Data table, filters, CRUD & CSV export
│   │       ├── batch-scan/page.tsx  # Admin-only multi-item photo extractor
│   │       ├── print-qr/page.tsx    # A4 / sticker sheet QR tag generator
│   │       └── team/page.tsx        # Admin-only user & role management
│   ├── (mobile)/                    # MOBILE PWA SHELL (Standalone + bottom tabs)
│   │   ├── layout.tsx               # Safe-area padding, locked zoom, bottom nav
│   │   └── m/
│   │       ├── page.tsx             # Field home, default location & quick actions
│   │       ├── inventory/page.tsx   # Swipeable card list + bottom sheets
│   │       ├── snap/page.tsx        # Dual-photo camera capture -> AI Snap-to-Fill
│   │       └── audit/page.tsx       # Live camera QR & barcode floor auditor
│   └── api/
│       ├── analyze-asset/route.ts   # Gemini 3.8 Flash single-item + label vision
│       └── analyze-batch/route.ts   # Admin-only Gemini 3.8 Flash multi-item vision
├── components/
│   ├── desktop/                     # Desktop-only tables, charts, print views
│   ├── mobile/                      # Mobile-only camera UI, bottom nav, sheets
│   ├── providers/role-provider.tsx  # Client context exposing { profile, isAdmin, isAuditor }
│   └── ui/                          # Shared shadcn/ui primitives (incl. Drawer)
├── lib/
│   ├── supabase/                    # Browser, SSR & profile/role helpers
│   ├── validations/asset.ts         # Shared Zod schemas & enums
│   └── image-compression.ts         # Client-side photo compressor
├── types/asset.ts                   # Shared TypeScript interfaces (Asset, Profile, Logs, AI)
└── proxy.ts                         # Next.js 16 proxy (formerly middleware.ts): auth guard + Phone -> /m, Desktop -> /dashboard

## Tech Stack & Libraries
- Framework: Next.js (App Router) + React + TypeScript
- Styling & UI: Tailwind CSS + shadcn/ui + Lucide Icons + Recharts
- Backend: Supabase (`@supabase/ssr`, `@supabase/supabase-js`) — Postgres, Auth, Storage (`asset-images` bucket), and Realtime
- Vision AI: `@google/genai` using `gemini-3.8-flash` (model id defined once in `src/lib/ai/gemini.ts`) with strict JSON Schema Structured Outputs
- Forms & Validation: React Hook Form + Zod
- Media & QR: `browser-image-compression`, `qrcode.react`, `@yudiel/react-qr-scanner`
- PWA Setup: Native Next.js `src/app/manifest.ts` + lightweight `public/sw.js` (DO NOT install deprecated `next-pwa`).

## Strict Engineering & Security Rules
1. Human-in-the-Loop AI: Vision AI outputs MUST pre-fill a reviewable form showing confidence indicators and `fields_to_verify` warnings. Never auto-insert AI guesses straight into the database without user confirmation.
2. Layout Isolation: Never render the desktop sidebar inside `(mobile)/m/*`, and never render the mobile bottom bar inside `(desktop)/dashboard/*`. Include a "Switch to Desktop / Mobile View" link on both shells.
3. Mobile PWA UX: On `/m/*`, ensure all form inputs use at least `16px` (`text-base`) font size so iOS Safari/PWA never auto-zooms on focus. Respect iOS safe areas (`env(safe-area-inset-bottom)`).
4. Shared Validation: Both `/dashboard` and `/m` forms must validate against `src/lib/validations/asset.ts`.
5. Role-Based Access Control (`admin` vs. `auditor`):
   - Every user has a `profiles` row (`role`: `'admin' | 'auditor'`). First user in an empty DB defaults to `'admin'`; all subsequent sign-ups default to `'auditor'`.
   - Database RLS & Triggers: Only `'admin'` can `DELETE` assets or modify roles in `profiles`. Triggers block `'auditor'` from modifying `purchase_price` or `purchase_date`. `asset_logs` is append-only (nobody can update or delete logs).
   - UI & API Enforcement: When `role === 'auditor'`, hide `purchase_price` inputs/columns, Total Portfolio Valuation KPIs/charts, CSV Export, Delete Asset buttons, Batch Scan (`/dashboard/batch-scan` & `/api/analyze-batch`), Team Management (`/dashboard/team`) and Borrowers & Face ID (`/dashboard/borrowers`).
6. Face data (kiosk Face ID): opt-in with recorded consent, enforced in the database. Store face embeddings only (never face photos), keep `face_templates.embedding` unreadable through the API (match only via `match_borrower_faces()`), process faces locally in `vision-service/`, and never send face images to Gemini or any cloud API. A face match only preselects the borrower; a person confirms before a loan is written.
