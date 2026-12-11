# Kinector

**Kinecting your team to its mission and vision.** Kinector is a phone-first app for any team that has staff, coordinators and leaders: church ministries, schools, sports teams, nonprofits and businesses. Raise problems by voice, log check-ins, share wins, send weekly leader packs, take attendance, chat, assign tasks, plan the calendar, track goals, and text the people you serve and their families. It replaces GroupMe for the team.

- **Installable web app (PWA):** open the link on a phone, tap *Add to Home Screen*, and it works like an app.
- **Voice first:** every place you would type has a mic. AI turns what you said into a clean summary, and you check it before anything is sent.
- **Any kind of team:** at sign-up you pick church, school, sports, nonprofit, business or other. The app's everyday words follow that choice ("students and parents", "athletes and parents"…), and each team is its own private account. (In the database the account table is still called `churches`.)
- **Privacy enforced by the database:** leaders never see notes about themselves, problems go only to coordinators and staff, and one team can never see another's data.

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
| Group texts to HS/MS students and parents: pick lists, type or speak, preview, send now or schedule, delivery counts, replies and text-back, STOP/START handled automatically, quiet hours | Done |
| Family phone numbers: paste-in import, permission tracking; coordinators see their group's, leaders only if staff approve | Done |
| Team chats: everyone, announcements (staff post), one per group (boys and girls apart), coordinators, direct messages; live updates; voice messages | Done |
| Photos on problems and wins. Name tags and other writing are found and blurred on the phone before upload; tap to blur more | Done |
| Tasks (assign by voice, leaders check off; coordinators see only their group's), 12-month calendar with RSVPs, goals with progress | Done |
| Push notifications | Next update (database tables for tasks, events and goals are already in place) |

## Going live: the accounts you need

Kinector plugs into three services. Each one is free or cheap to start.

1. **Supabase** (database, sign-in, the AI function) – free tier is enough to start.
2. **Twilio** (sends the sign-in codes by text) – connected inside Supabase, so the app never sees it.
3. **Anthropic** (the AI that writes the summaries) – an API key from console.anthropic.com.

### Step by step

1. Create a project at [supabase.com](https://supabase.com).
2. In the Supabase dashboard, open **SQL Editor**, paste the contents of each file in `supabase/migrations/` (oldest first), and run them. (This also creates the private `photos` storage bucket.)
3. Turn on phone sign-in: **Authentication > Sign In / Providers > Phone**, enable it, and enter your Twilio Account SID, Auth Token and Messaging Service SID.
4. Add the AI function. With the [Supabase CLI](https://supabase.com/docs/guides/cli) installed:
   ```bash
   supabase link --project-ref YOUR_PROJECT_REF
   supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
   supabase functions deploy summarize
   ```
5. Copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Supabase: **Project Settings > API**).
6. Turn on group texts (optional, can be done later). See **Group texts** below.
7. Run `npm run dev`, sign in with your phone number, choose **Start a new church**, and you're the admin. Invite your team from the Leaders tab.

To put it on the internet, connect this repository to a host such as Vercel or Netlify (build command `npm run build`, output folder `dist`) and add the same two `VITE_` settings there.

## Group texts (Twilio)

Students and parents get normal text messages from one church number. They never need the app.

1. In [Twilio](https://console.twilio.com), buy a local phone number. Under **Messaging > Regulatory compliance**, register your church for **A2P 10DLC** (a brand and a campaign). US carriers block group texts from unregistered numbers. Churches usually qualify for the cheaper non-profit tier. Approval takes a few days.
2. On the number's settings page, under **Messaging**, set **A message comes in** to a webhook: `https://YOUR_PROJECT_REF.supabase.co/functions/v1/sms-webhook` (HTTP POST).
3. Deploy the two texting functions and give them your Twilio keys:
   ```bash
   supabase secrets set TWILIO_ACCOUNT_SID=AC... TWILIO_AUTH_TOKEN=... CRON_SECRET=any-long-random-words
   supabase functions deploy sms --no-verify-jwt
   supabase functions deploy sms-webhook --no-verify-jwt
   ```
   (Both functions check who is calling themselves: `sms` checks the person is signed-in staff, and `sms-webhook` checks Twilio's signature.)
4. Tell Kinector your number. In the **SQL Editor**, run:
   ```sql
   update churches set sms_number = '15551234567', timezone = 'America/Chicago';
   ```
5. Scheduled texts: in the **SQL Editor**, enable the `pg_cron` and `pg_net` extensions, then run:
   ```sql
   select cron.schedule('send-scheduled-texts', '* * * * *', $$
     select net.http_post(
       url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/sms',
       headers := '{"Content-Type": "application/json", "x-cron-secret": "SAME-CRON-SECRET"}'::jsonb,
       body := '{"action": "dispatch"}'::jsonb)
   $$);
   ```

Rules the app follows:
- Only numbers marked as having **permission** get group texts. Mark this when you add families (for example, from a sign-up form where parents check "OK to text").
- Anyone who texts **STOP** is removed right away, and only they can turn it back on by texting **START**. Twilio sends the confirmation texts.
- Group texts sent between 8 PM and 8 AM (church time zone) wait until 8 AM. Each one starts with the church name and ends with "Reply STOP to opt out."
- A parent with two kids gets one text, not two.

## For developers

- React + TypeScript + Vite, React Query, `vite-plugin-pwa`.
- `src/data/types.ts` defines one `Api` interface with two implementations: `live.ts` (Supabase) and `demo.ts` (on-device sample data). `src/data/index.ts` picks one based on the environment.
- Voice uses the browser's speech recognition where available, with phone keyboard dictation as the fallback. The AI runs in `supabase/functions/summarize`, so the key never reaches a phone. Audio is never stored; only the text.
- Texting: `supabase/functions/sms` (send and schedule, via the Twilio REST API) and `supabase/functions/sms-webhook` (replies, delivery reports, STOP/START). Only staff can send. Phone numbers live in `student_contacts`, apart from the roster that leaders can read.
- Photos: `src/photos/`. Tesseract (WASM, self-hosted in `public/ocr`, copied from `node_modules` by `scripts/copy-ocr.mjs`) finds writing on the device, and the app pixelates it before upload. Files go to the private `photos` storage bucket; problem photos are only readable by people who can see that problem.
- Tests: `npm test` (app logic) and `npm run test:db` (database privacy rules; needs a local Postgres).
