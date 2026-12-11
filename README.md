# Kinector

Keep your ministry team connected. Kinector is a phone-first app for church staff, coordinators and volunteer leaders: raise problems by voice, log check-ins, share wins, and (soon) weekly leader packs, attendance, chats, tasks and group texts. It replaces GroupMe for the team.

- **Installable web app (PWA):** open the link on a phone, tap *Add to Home Screen*, and it works like an app.
- **Voice first:** every place you would type has a mic. AI turns what you said into a clean summary, and you check it before anything is sent.
- **One private account per church:** built from day one to be offered to other churches.
- **Privacy enforced by the database:** leaders never see notes about themselves, problems go only to coordinators and staff, and one church can never see another's data.

## Try it right now (demo mode)

With no accounts set up, Kinector runs with sample data saved on your device.

```bash
npm install
npm run dev
```

Open the link it prints, enter any phone number and any 6-digit code, then pick Staff, Coordinator or Leader.

## What's built so far

| Area | Status |
| --- | --- |
| Phone-number sign-in, invite-only, start a new church | Done |
| Home screens for staff/coordinators and for leaders | Done |
| Raise a problem by voice, AI summary, coordinator inbox, owner, replies, resolve | Done |
| Leaders list with last-connected badges, profiles, voice check-in notes | Done |
| Invite people by phone number | Done |
| Wins feed with cheers | Done |
| Weekly leader packs: write, schedule, send to all or some groups, see who opened and who's ready | Done |
| Attendance: rosters, check off by tap or voice, guests, missing-3-weeks alerts, weekly trends | Done |
| Chats, tasks, calendar, goals, group texts | Next updates (database tables for tasks, events and goals are already in place) |

## Going live: the accounts you need

Kinector plugs into three services. Each one is free or cheap to start.

1. **Supabase** (database, sign-in, the AI function) – free tier is enough to start.
2. **Twilio** (sends the sign-in codes by text) – connected inside Supabase, so the app never sees it.
3. **Anthropic** (the AI that writes the summaries) – an API key from console.anthropic.com.

### Step by step

1. Create a project at [supabase.com](https://supabase.com).
2. In the Supabase dashboard, open **SQL Editor**, paste the contents of each file in `supabase/migrations/` (oldest first), and run them.
3. Turn on phone sign-in: **Authentication > Sign In / Providers > Phone**, enable it, and enter your Twilio Account SID, Auth Token and Messaging Service SID.
4. Add the AI function. With the [Supabase CLI](https://supabase.com/docs/guides/cli) installed:
   ```bash
   supabase link --project-ref YOUR_PROJECT_REF
   supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
   supabase functions deploy summarize
   ```
5. Copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Supabase: **Project Settings > API**).
6. Run `npm run dev`, sign in with your phone number, choose **Start a new church**, and you're the admin. Invite your team from the Leaders tab.

To put it on the internet, connect this repository to a host such as Vercel or Netlify (build command `npm run build`, output folder `dist`) and add the same two `VITE_` settings there.

## For developers

- React + TypeScript + Vite, React Query, `vite-plugin-pwa`.
- `src/data/types.ts` defines one `Api` interface with two implementations: `live.ts` (Supabase) and `demo.ts` (on-device sample data). `src/data/index.ts` picks one based on the environment.
- Voice uses the browser's speech recognition where available, with phone keyboard dictation as the fallback. The AI runs in `supabase/functions/summarize`, so the key never reaches a phone. Audio is never stored; only the text.
- Tests: `npm test` (app logic) and `npm run test:db` (database privacy rules; needs a local Postgres).
