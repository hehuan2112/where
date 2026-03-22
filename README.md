# 📍 Where — Daily Location Challenge

A daily location-guessing web app. Each day a new photo drops; players click a map to guess where in the world the photo was taken.

---

## Architecture Overview

```
┌──────────────────────────────────────┐
│           Browser (Vue 3)            │
│  Home · Game · Leaderboard · Profile │
│  reads public_challenges view only   │
└────────────┬─────────────────────────┘
             │ HTTPS
             ▼
┌──────────────────────────────────────┐
│         Supabase Project             │
│                                      │
│  ┌──────────────┐  ┌──────────────┐  │
│  │  Postgres DB │  │ Edge Function│  │
│  │  (RLS on)    │  │ submit-guess │  │
│  │              │  │              │  │
│  │  challenges  │◄─│ reads secret │  │
│  │  guesses     │  │ coords here  │  │
│  │  profiles    │  │ only         │  │
│  └──────────────┘  └──────────────┘  │
│  ┌──────────────┐  ┌──────────────┐  │
│  │   Storage    │  │    Auth      │  │
│  │  (images)    │  │  (optional)  │  │
│  └──────────────┘  └──────────────┘  │
└──────────────────────────────────────┘
             ▲
             │ bun scripts/ingest-challenges.ts
┌──────────────────────────────────────┐
│     Admin / scripts/ (server only)   │
│  ingest-challenges.ts                │
│  service-role key only               │
└──────────────────────────────────────┘
```

### Key security principle
`target_lat` / `target_lng` are stored in the `challenges` table but:
- The `public_challenges` **view** strips them out — the browser only reads this view.
- RLS on the base `challenges` table blocks all direct client access (`using (false)`).
- Only the **Edge Function** (running with the service-role key) reads the real coordinates to calculate the score.

---

## Project Structure

```
where/
├── src/                        # Vue 3 frontend
│   ├── assets/main.css         # Tailwind + component styles
│   ├── components/
│   │   ├── NavBar.vue
│   │   ├── MapPicker.vue       # Leaflet-based interactive map
│   │   └── ResultCard.vue      # Post-submission result panel
│   ├── composables/
│   │   └── useSession.ts       # Anonymous session ID (localStorage)
│   ├── lib/
│   │   └── supabase.ts         # Supabase client (anon key)
│   ├── pages/
│   │   ├── HomePage.vue
│   │   ├── GamePage.vue
│   │   ├── LeaderboardPage.vue
│   │   ├── AuthPage.vue
│   │   └── ProfilePage.vue
│   ├── router/index.ts
│   ├── stores/
│   │   ├── auth.ts             # Pinia: auth state
│   │   └── challenge.ts        # Pinia: challenges + submission
│   └── types/index.ts
├── supabase/
│   ├── functions/
│   │   └── submit-guess/
│   │       └── index.ts        # Edge Function (Deno)
│   └── migrations/
│       └── 001_initial_schema.sql
├── scripts/
│   ├── ingest-challenges.ts    # Admin CLI for content ingestion
│   ├── challenges/
│   │   └── manifest.json       # Challenge data source
│   └── package.json
├── .env.example
├── package.json
├── tailwind.config.ts
├── vite.config.ts
└── tsconfig.json
```

---

## Quick Start

### 1. Clone & install

```bash
git clone <repo>
cd where
bun install
```

### 2. Create a Supabase project

Go to [supabase.com](https://supabase.com), create a new project, then:

```bash
cp .env.example .env.local
# Fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
```

### 3. Apply the database schema

In the Supabase dashboard → SQL Editor, paste and run the contents of:

```
supabase/migrations/001_initial_schema.sql
```

Or use the Supabase CLI:

```bash
supabase db push
```

### 4. Deploy the Edge Function

```bash
# Install Supabase CLI if needed: https://supabase.com/docs/guides/cli
supabase functions deploy submit-guess
```

The Edge Function needs these secrets set in your Supabase project:

```bash
supabase secrets set SUPABASE_ANON_KEY=<your-anon-key>
# SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are auto-injected by Supabase
```

### 5. Run the dev server

```bash
bun run dev
```

---

## Ingesting Challenges

Challenges are managed via the admin script — never through the frontend.

### Prepare your manifest

Edit `scripts/challenges/manifest.json`:

```json
[
  {
    "slug": "unique-stable-id",
    "title": "Challenge display name",
    "image_url": "https://...",
    "release_date": "2025-06-01",
    "status": "scheduled",
    "difficulty": "medium",
    "hint": "Optional hint for players",
    "target_lat": 48.8584,
    "target_lng": 2.2945
  }
]
```

**`slug`** is used as a human-readable external key for idempotency — it must be unique per entry in the manifest but is not stored as a column (we match on `title + release_date` in the DB). A future improvement is to add a `slug` column and use it as the upsert key.

### Run ingestion

```bash
# Set env vars for scripts (service-role key required)
cp .env.example .env.local
# fill in SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY

# Dry run (validate only, no DB writes)
cd scripts && bun run ingest:dry

# Actually insert / update
bun run ingest

# With local image upload to Supabase Storage
bun run ingest -- --upload-images
```

### Running from cron

```cron
# Ingest challenges daily at 00:05 UTC
5 0 * * * cd /path/to/where && SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... bun run scripts/ingest-challenges.ts >> /var/log/where-ingest.log 2>&1
```

---

## Database Schema Summary

| Table / View         | Purpose                                | Exposed to client? |
|----------------------|----------------------------------------|--------------------|
| `challenges`         | Full challenge data incl. coordinates  | No — RLS blocks all |
| `public_challenges`  | View — coordinates stripped out        | Yes — read-only     |
| `guesses`            | Submitted guesses + results            | Yes — read-only     |
| `profiles`           | Auth user display names                | Yes — read-only     |
| `leaderboard`        | View — ranked guesses with names       | Yes — read-only     |

### Preventing duplicate submissions

Two partial unique indexes enforce one guess per identity per challenge:

```sql
-- Logged-in users
CREATE UNIQUE INDEX ON guesses(challenge_id, user_id) WHERE user_id IS NOT NULL;

-- Anonymous users
CREATE UNIQUE INDEX ON guesses(challenge_id, anonymous_session_id) WHERE anonymous_session_id IS NOT NULL;
```

The Edge Function also checks before inserting and returns `409` on duplicates.

---

## Map Choice: Leaflet

We use **Leaflet** directly (not a Vue wrapper) with **CartoDB Dark Matter** tiles.

**Why Leaflet:**
- Lightweight, no API key required for chosen tile provider (CartoDB)
- First-class TypeScript types via `@types/leaflet`
- Dark tile theme matches the app aesthetic out of the box

---

## Anonymous vs Logged-in Users

| Feature                  | Anonymous | Logged-in |
|--------------------------|-----------|-----------|
| Play daily challenge     | Yes       | Yes       |
| One submission enforced  | Yes (session ID) | Yes (user ID) |
| Leaderboard appearance   | Yes as "Anonymous" | Yes with username |
| Profile / history        | No        | Yes       |
| Persistent identity      | No (localStorage) | Yes |

---

## Distance Feedback

| Distance   | Message |
|-----------|---------|
| < 1 km    | "Spot on! You're basically standing there." |
| < 10 km   | "Just a short walk away…" |
| < 50 km   | "A quick drive would get you there…" |
| < 300 km  | "A solid road trip — pack some snacks." |
| < 1000 km | "You'd be driving most of the day…" |
| < 3000 km | "Better book a flight…" |
| < 8000 km | "You're on a different continent entirely." |
| >= 8000 km | "That's almost halfway around the world." |

Scoring: `max(0, round(5000 - distance_km * 1.5))` — max 5 000 points.

---

## MVP Limitations

- **Slug column not in DB** — idempotency key is `(title, release_date)`. Add a `slug TEXT UNIQUE` column to `challenges` for a more robust ingestion key.
- **No email confirmation gate** — Supabase Auth requires email confirmation by default; disable in dashboard for fast local testing.
- **Anonymous session durability** — if a user clears localStorage they can re-submit. Acceptable for MVP.
- **Leaderboard RLS** — `guesses` are publicly readable (needed for leaderboard). In production you may want to hide raw guess coordinates.
- **No image CDN** — Supabase Storage works for MVP; add a CDN layer for production scale.
- **Edge Function cold start** — first invocation may be slow; Supabase keeps functions warm in production.
