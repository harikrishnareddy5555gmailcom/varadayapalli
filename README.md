# Varadayapalli Village Connect

A full-stack community platform built for **Varadayapalli** village — available on **Web (PWA)** and **Android** (Capacitor 8).

Connects villagers in one place for daily updates, memories, events, polls, complaints, donations, local businesses, live tournament scoring, and community management.

---

## Features

- **Community Feed & Village Statuses** — Posts, likes, nested comments, 24-hour statuses/stories, announcements, and shareable post links.
- **Memories Gallery** — Multi-photo and multi-video uploads with adaptive in-browser video compression, upload queue concurrency control, reactions, and comments.
- **Events & Smart Reminders** — Village events, sub-programs, and automated local/push notifications.
- **Live Games & Tournaments** — Real-time Kabaddi & Cricket scoring, timers, teams, player stats, and commentary.
- **Donations & Expense Tracking** — Transparent campaigns, donations, expenses, and audit reports (English & Telugu).
- **Discussions, Polls & Complaints** — Community threads, live voting, and village issue tracking with status updates.
- **Business Directory & Village Map** — Local shops/services and interactive Leaflet map view.
- **Teams & Documents** — Volunteer teams, tasks, team chat, and cached village documents.
- **Admin Dashboard** — User approvals, village management, payment settings, reports, account deletion workflow, and audit logs.
- **AI Village Assistant** — Built-in assistant backed by Supabase Edge Functions.

---

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui (Radix UI), TanStack React Query
- **Mobile:** Capacitor 8 (Android), Push Notifications, Local Notifications, Biometric/App Lock, OTA Web Bundle Updates
- **Backend:** Supabase (PostgreSQL, Auth, Realtime, Edge Functions, `pg_cron` + `pg_net`)
- **Media:** Cloudinary & Cloudflare R2 with adaptive client-side video compression
- **Email Delivery:** Brevo (password reset & automated weekly superadmin digest)
- **Maps & Charts:** Leaflet, Recharts

---

## Reliability & Performance Architecture

- **Supabase Request Pipeline** (`src/lib/supabaseRequestPipeline.ts`) — Singleflight GET deduplication, priority FIFO queue (auth prioritized, max 3 concurrent calls per tab), 15s request timeout, and circuit breaker with exponential jittered cooldown.
- **Realtime Coalescing** (`src/hooks/useVillageLiveUpdates.ts`) — Single multiplexed WebSocket channel per user with debounced/jittered active-only invalidation and background safety-net reconciliation.
- **Multi-Layer Caching** — Persistent React Query cache (`localStorage`), Service Worker cache (`public/sw.js`) for static assets & Cloudinary images, and offline mutation queue (`src/lib/offlineQueue.ts`).
- **Automated Maintenance** — Supabase `pg_cron` scheduled jobs for hourly status cleanup, daily account deletions, weekly Brevo superadmin digest, and mid-week keep-alive.

---

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
# Create a .env file with your Supabase & Cloudinary configuration:
# VITE_SUPABASE_URL=
# VITE_SUPABASE_ANON_KEY=
# VITE_CLOUDINARY_CLOUD_NAME=
# VITE_CLOUDINARY_UPLOAD_PRESET=

# 3. Start the dev server
npm run dev
```

---

## Build & Testing

```bash
# Run unit tests
npm test

# Production web build (+ OTA manifest generation)
npm run build

# Sync web assets to Android (Capacitor)
npx cap sync android

# Build signed release Android APK
npm run build:apk
```

---

## Deployment

- **Web Hosting:** Deploy directly from the `main` branch on **Vercel**.
- **Backend:** Deploy Supabase migrations and Edge Functions under `supabase/` via the Supabase CLI.
- **Android:** Synced with Capacitor (`android/`), with `public/ota/releases/` excluded from APK packaging to keep the installer slim (`~8 MB`).

---

## Author & Ownership

Built and maintained by **Hari Krishna Reddy** for **Varadayapalli**.
