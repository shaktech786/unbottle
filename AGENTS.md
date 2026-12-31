# Unbottle

An AI music production companion that helps solo musicians take an idea to a finished track.
Next.js 16 App Router, TypeScript (strict), Tailwind CSS 4, Supabase, Claude, Tone.js. npm, Node 24.

## Commands

- `npm run dev`: local dev server.
- `npm run verify:push`: typecheck then lint. Fast, run before pushing.
- `npm run verify`: verify:push, Supabase grants guard and its tests, unit tests, build.
- `npm run typecheck`, `npm run lint`, `npm test` (Vitest, run once), `npm run build`.
- `npm run test:e2e`: Playwright. Not part of `verify`.

CI (`.github/workflows/ci.yml`) runs the `verify` checks on push to `main`. `e2e.yml` runs Playwright.

The build passes without env values. `ci.yml` sets placeholders for `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_ANON_KEY`.

## Layout

- `src/app/`: routes. `(app)` is signed in, `(auth)` is login and signup, `api/` holds the route handlers.
- `src/components/`: UI by feature, with shared primitives in `ui/`.
- `src/lib/`: AI, audio, MIDI, music, session, Supabase and other logic. Tests sit beside the code as `*.test.ts`.
- `src/proxy.ts`: request proxy.
- `supabase/migrations/`: database changes.
- `e2e/`: Playwright tests. `scripts/`: the grants guard.

## Hazards

- New public tables need explicit GRANTs to `anon`, `authenticated` and `service_role` in the same migration.
  `scripts/check-supabase-grants.mjs` enforces it.
- Every table has Row Level Security. Keep it that way for new ones.
- The Supabase service role key is server side only.
- Without Supabase configured the app uses an in-memory store, so data is lost on restart.
- This repository is public.

<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->
