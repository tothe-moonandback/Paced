# Slate

A day planner for uni. It pulls your assignment deadlines from Moodle, puts them next to your weekly timetable, and fills your free time with study blocks so you finish before each deadline. It can send push notifications to your phone when a new assignment shows up and before things are due, and it can show your university inbox (read-only).

Built as a web app (PWA). On iPhone you add it to the Home Screen and it behaves like a normal app, notifications included.

## What it does

- **Today**: countdown to your next deadline, a timeline of your day (classes, events, tasks, study blocks, deadlines) with a line showing the current time, and a 7-day strip to look ahead.
- **Deadlines**: everything due, grouped into past due, next 7 days and later. Tick things off, set how long each one will take you.
- **Study planner**: earliest deadline first. It only uses time you're free (outside classes and events, inside your day hours), caps study per day, never makes blocks shorter than 30 minutes, and warns you when there isn't enough time left.
- **Exams**: paste the exam table from Student Zone (or add exams one by one). Each exam gets revision blocks in the days before it, starting a week out by default. Exams show in the countdown, the timeline and your reminders.
- **Week**: your timetable, Saturday to Friday, plus one-off events like quizzes.
- **Mail**: your university Outlook inbox with coursework emails filtered out, and a button to turn an email into a deadline.
- **Notifications** (hourly check on the server): new assignment on Moodle, reminders before each deadline (you pick: 1 week, 3 days, 1 day, 6h, 3h, 1h), and a morning summary.
- Works offline once loaded. Dark mode follows your phone.

## How the university connection works

**Moodle (e-learning.msa.edu.eg)**: Moodle can export your calendar as a private link. That link has every assignment due date in it. Slate reads that link, so no password is stored anywhere.

**University mail**: you sign in on Microsoft's own page. Slate asks for `Mail.Read` only, which means it can read your inbox and nothing else. It cannot send, delete or move mail. The sign-in token stays on your phone.

Your password never touches this app or its server.

## Setup

You need a GitHub account and a free Netlify account.

### 1. Deploy to Netlify

1. On Netlify: **Add new site**, then **Import an existing project**, then pick this GitHub repo.
2. Leave the build settings as they are (`netlify.toml` already sets them) and deploy.

### 2. Turn on notifications (server keys)

Run this once on your laptop, inside the project folder:

```bash
npm install
```

```bash
npx web-push generate-vapid-keys
```

In Netlify, go to **Site configuration**, then **Environment variables**, and add:

| Key | Value |
| --- | --- |
| `VAPID_PUBLIC_KEY` | the public key from the command |
| `VAPID_PRIVATE_KEY` | the private key from the command |
| `VAPID_SUBJECT` | `mailto:` followed by your email |

Redeploy after adding them (**Deploys**, then **Trigger deploy**).

### 3. Install on your iPhone

1. Open your Netlify link in **Safari**.
2. Tap **Share**, then **Add to Home Screen**.
3. Open Slate from the Home Screen icon (not from Safari). Notifications only work this way on iOS.
4. Go to **Settings** and tap **Turn on notifications**, then **Send test**.

### 4. Connect Moodle

1. Log in to https://e-learning.msa.edu.eg
2. Go to **Calendar**, then **Import or export calendars**, then **Export calendar**.
3. Choose **All courses** and **Recent and next 60 days**.
4. Tap **Get calendar URL** and copy the link.
5. In Slate: **Settings**, then **Connect Moodle calendar**, paste it.

Treat that link like a password: anyone with it can read your Moodle calendar. If it leaks, export a new one in Moodle.

### 5. Connect university mail (optional)

This needs a Microsoft app registration, which is free.

1. Go to https://portal.azure.com and sign in (a personal Microsoft account works).
2. Open **Microsoft Entra ID**, then **App registrations**, then **New registration**.
3. Name: `Slate`. Supported account types: **Accounts in any organizational directory (Multitenant)**.
4. Redirect URI: platform **Single-page application (SPA)**, value `https://YOUR-SITE.netlify.app/` (with the slash at the end).
5. After it's created, open **API permissions**, then **Add a permission**, then **Microsoft Graph**, then **Delegated**, and add `Mail.Read`, `User.Read` and `offline_access`.
6. Copy the **Application (client) ID** from the Overview page.
7. In Netlify, add the environment variable `MS_CLIENT_ID` with that ID, and redeploy.
8. In Slate, open **Mail** and tap **Sign in with Microsoft** using your university account.

If Microsoft says **"Need admin approval"**, the university's IT has blocked students from approving outside apps. Nothing on our side can get around that. Your options are asking MSA IT to approve the app (it only reads mail), or skipping mail and relying on Moodle, which already has the deadlines.

Microsoft limits web-app sign-ins to 24 hours without activity, so if you don't open the Mail tab for a day you'll be asked to sign in again.

## Privacy

- Your timetable, tasks, settings and mail stay on your phone (browser storage).
- The server (Netlify Blobs) only keeps what the hourly reminder check needs: your push subscription, your calendar links, which items you've finished, deadlines you added by hand, and your reminder settings.
- The calendar proxy only accepts known calendar hosts (MSA Moodle, Outlook, Google Calendar). Add more with an `ALLOWED_FEED_HOSTS` env var, comma separated.
- Use **Settings, Save backup** before you clear Safari data or change phones.

## Project layout

```
public/                 the app (plain HTML, CSS, JS modules, no build step)
  js/app.js             screens and interactions
  js/planner.js         study block scheduling
  js/exams.js           reads a pasted exam timetable
  js/preset-exams.js    this term's finals, offered once
  js/ics.js             iCal parser (shared with the server)
  js/mail.js            Microsoft sign-in and inbox (read-only)
  js/store.js           local data
  sw.js                 offline cache and notification display
netlify/functions/
  ics.mjs               /api/ics: fetches a calendar link for the app
  sync.mjs              /api/sync: saves what the reminder job needs
  check.mjs             runs every hour and sends notifications
  test-push.mjs         /api/test-push
  config.mjs            /api/config: public keys for the app
  lib/notify.mjs        reminder rules (unit tested)
test/                   node --test
```

## Develop

```bash
npm install
```

```bash
npm test
```

```bash
npx netlify dev
```

## Things to know

- The hourly check means a "3 hours before" reminder arrives somewhere between 3h and 2h before.
- Deadlines come from Moodle's calendar. If a doctor posts a deadline only in an announcement or email and not as a Moodle activity, it won't be in the calendar. Use the + button or **Add as deadline** from the Mail tab.
- Moodle's export link covers the period you chose when exporting. "Recent and next 60 days" is the best option.
