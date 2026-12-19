# Paced

A day planner for uni. It pulls your assignment deadlines from Moodle, puts them next to your weekly timetable, and fills your free time with study blocks so you finish before each deadline. It can send push notifications to your phone when a new assignment shows up and before things are due, and it can show your university inbox (read-only).

Built as a web app (PWA). On iPhone you add it to the Home Screen and it behaves like a normal app, notifications included.

## What it does

- **Today**: countdown to your next deadline, a timeline of your day (classes, events, tasks, study blocks, deadlines) with a line showing the current time, and a 7-day strip to look ahead.
- **Deadlines**: everything due, grouped into past due, next 7 days and later. Tick things off, set how long each one will take you.
- **Study planner**: earliest deadline first. It only uses time you're free (outside classes and events, inside your day hours), caps study per day, never makes blocks shorter than 30 minutes, and warns you when there isn't enough time left.
- **Exams**: paste the exam table from Student Zone (or add exams one by one). Each exam gets revision blocks in the days before it, starting a week out by default. Exams show in the countdown, the timeline and your reminders.
- **Week**: your timetable, Saturday to Friday, plus one-off events like quizzes.
- **Mail**: your university inbox, checked every hour. Coursework emails get a notification, show up on Today, and can be turned into a deadline with one tap.
- **Notifications** (hourly check on the server): new assignment on Moodle, new coursework email, reminders before each deadline (you pick: 1 week, 3 days, 1 day, 6h, 3h, 1h), and a morning summary.
- Works offline once loaded. All times are 12-hour.

## How the university connection works

**Moodle (e-learning.msa.edu.eg)**: Moodle can export your calendar as a private link. That link has every assignment due date in it. Paced reads that link, so no password is stored anywhere.

**University mail**: you sign in on Microsoft's own page. Paced asks for `Mail.Read` only, which means it can read your inbox and nothing else. It cannot send, delete or move mail.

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
3. Open Paced from the Home Screen icon (not from Safari). Notifications only work this way on iOS.
4. Go to **Settings** and tap **Turn on notifications**, then **Send test**.

### 4. Connect Moodle

1. Log in to https://e-learning.msa.edu.eg
2. Go to **Calendar**, then **Import or export calendars**, then **Export calendar**.
3. Choose **All courses** and **Recent and next 60 days**.
4. Tap **Get calendar URL** and copy the link.
5. In Paced: **Settings**, then **Connect Moodle calendar**, paste it.

Treat that link like a password: anyone with it can read your Moodle calendar. If it leaks, export a new one in Moodle.

### 5. Connect university mail

This lets Paced check your MSA inbox every hour and notify you about coursework emails (assignments, quizzes, deadlines, sheets), in English or Arabic. It needs a free Microsoft app registration.

1. Go to https://portal.azure.com and sign in (a personal Microsoft account works).
2. Open **Microsoft Entra ID**, then **App registrations**, then **New registration**.
3. Name: `Paced`. Supported account types: **Accounts in any organizational directory (Multitenant)**.
4. Redirect URI: platform **Web**, value `https://YOUR-SITE.netlify.app/api/ms/callback`
5. Open **API permissions**, then **Add a permission**, then **Microsoft Graph**, then **Delegated**, and add `Mail.Read`, `User.Read` and `offline_access`.
6. Open **Certificates & secrets**, then **New client secret**. Copy the secret **Value** right away (it's shown once).
7. Copy the **Application (client) ID** from the Overview page.
8. In Netlify, add `MS_CLIENT_ID` and `MS_CLIENT_SECRET` with those values, then redeploy.
9. In Paced, open **Mail** and tap **Sign in with Microsoft**. Use your university account. Your password goes to Microsoft only, never to Paced.

If Microsoft says **"Need admin approval"**, MSA's IT has blocked students from approving outside apps. Nothing on our side can get around that. You can ask MSA IT to approve it (it only reads mail), or rely on Moodle, which already has the deadlines.

Read-only means read-only: with `Mail.Read` Paced cannot send, reply, delete or move anything.

## Privacy

- Your timetable, tasks and settings stay on your phone (browser storage).
- The server (Netlify Blobs) keeps what the hourly check needs: your push subscription, calendar links, finished items, deadlines and exams, reminder settings, and, if you connect mail, the Microsoft sign-in token. Disconnecting mail in the app deletes the token. You can also revoke it any time at https://myapps.microsoft.com.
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
  js/mail.js            mail tab (talks to /api/mail)
  js/mailfilter.js      decides which emails are coursework
  js/store.js           local data
  sw.js                 offline cache and notification display
netlify/functions/
  ics.mjs               /api/ics: fetches a calendar link for the app
  sync.mjs              /api/sync: saves what the reminder job needs
  check.mjs             runs every hour and sends notifications
  test-push.mjs         /api/test-push
  config.mjs            /api/config: public keys for the app
  ms-login.mjs          /api/ms/login: starts Microsoft sign-in
  ms-callback.mjs       /api/ms/callback: finishes it, stores the token
  mail.mjs              /api/mail: inbox for the app, disconnect
  lib/msgraph.mjs       Microsoft Graph calls (read-only)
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
