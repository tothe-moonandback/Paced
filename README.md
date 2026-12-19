# Paced

[![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/tothe-moonandback/Paced)

A planner for uni and the rest of your day. It pulls your assignment deadlines from Moodle, puts them next to your weekly timetable, and fills your free time with study blocks so you finish before each deadline. Each course gets its own study tracker you can download as an Excel sheet, there's a focus timer that logs your hours, a study chat that answers from your own course files, and a Life tab for habits and spending. It sends push notifications when a new assignment shows up and before things are due, and it can watch your university inbox (read-only).

Open it at https://tothe-moonandback.github.io/Paced/ (GitHub Pages) or https://paced-ukbh.netlify.app (Netlify). Both are the same app and update on every push to `main`; the server parts always run on Netlify.

Built as a web app (PWA). On iPhone you add it to the Home Screen and it behaves like a normal app, notifications included.

## What it does

- **Today**: countdown to your next deadline, a timeline of your day (classes, events, tasks, study blocks, deadlines) with a line showing the current time, and a 7-day strip to look ahead.
- **Deadlines**: everything due, grouped into past due, next 7 days and later. Tick things off, set how long each one will take you.
- **Study planner**: earliest deadline first. It only uses time you're free (outside classes and events, inside your day hours), caps study per day, never makes blocks shorter than 30 minutes, and warns you when there isn't enough time left.
- **Exams**: paste the exam table from Student Zone (or add exams one by one). Each exam gets revision blocks in the days before it, starting a week out by default. Exams show in the countdown, the timeline and your reminders.
- **Week**: your timetable, Saturday to Friday, plus one-off events like quizzes.
- **Study, per course**: hours this week against a weekly goal, a day-by-day bar chart, topics with a status (not started, studying, needs review, got it), and a log of every session. **Download Excel** gives you one sheet per course plus an overview with exam countdowns and this week's hours per day.
- **Focus timer**: 15 to 90 minute sessions for a course and topic. Keeps the screen on, chimes at the end, logs the minutes to that course, then offers a break.
- **Ask**: a study chat per course, answered by Claude. Upload slides, notes, past papers or photos of the board to a course and the answers come from them. It also knows your exam dates, topics and deadlines, so "what should I study tonight" gets a real answer. Replies in Egyptian Arabic, Franco or English, whatever you write in. It can also read your material and fill in the course's topic list for you.
- **Life**: daily habits with streaks and a 7-day view, and a spending tracker in EGP with a monthly budget that tells you how much you can spend per day for the rest of the month.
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

1. Click **Deploy to Netlify** at the top of this page and sign in with GitHub.
2. Paste your Claude API key when it asks for `ANTHROPIC_API_KEY` (see step 2). You can leave it empty and add it later.
3. Click **Save & Deploy**. Every push to `main` redeploys on its own.

Push notification keys are generated and saved on the first run, so there's nothing to set up for notifications. If you'd rather use your own, set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (from `npx web-push generate-vapid-keys`).

### 2. Claude API key (for Ask)

1. Go to https://console.anthropic.com, sign in, add a little credit under **Billing**.
2. **API keys**, then **Create key**. Copy it.
3. In Netlify: **Site configuration**, **Environment variables**, add `ANTHROPIC_API_KEY`, then **Deploys**, **Trigger deploy**.
4. In Paced, open **Ask** and tap **Set up**. That phone gets a private key. To use Ask on your laptop too, open **Settings**, **Ask**, **Show key** on the phone and paste it on the laptop. Nobody without that key can use your credit.

Cost: Ask uses Claude Opus 5.5 ($4 per million input tokens, $20 per million output). A normal question with no files costs well under a cent. With course files attached, each question also sends the files: a 30-page slide PDF is somewhere around 50k to 90k tokens, so 25 to 45 cents for the first question. Follow-up questions within 5 minutes reuse a cache and cost about 2 cents for the files. So upload the files you actually need, not the whole drive. To use a different model set `CHAT_MODEL`, for example `claude-sonnet-5-5` (half the price) or `claude-haiku-5-5` (much cheaper, weaker on hard maths).

If Claude declines a question for safety reasons, the request is retried on a fallback model automatically.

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

- Your timetable, tasks, study log, habits, spending, chats and settings stay on your phone (browser storage).
- Course files you upload to Ask go to your Claude account's file storage (the Files API) and are listed in your Netlify site. They are never put in this repo. Removing a file in the app deletes it from Claude too.
- Questions you send to Ask, with your exam dates, topics and deadlines for context, go to the Claude API.
- The server (Netlify Blobs) keeps what the hourly check needs: your push subscription, calendar links, finished items, deadlines and exams, reminder settings, and, if you connect mail, the Microsoft sign-in token. Disconnecting mail in the app deletes the token. You can also revoke it any time at https://myapps.microsoft.com.
- The calendar proxy only accepts known calendar hosts (MSA Moodle, Outlook, Google Calendar). Add more with an `ALLOWED_FEED_HOSTS` env var, comma separated.
- Use **Settings, Save backup** before you clear Safari data or change phones. The backup leaves out your Ask key.

## Project layout

```
public/                 the app (plain HTML, CSS, JS modules, no build step)
  js/app.js             screens, routing and the Today/Deadlines/Week/Mail/Settings tabs
  js/courses.js         per-course tracker, study log, Excel export
  js/xlsx.js            tiny .xlsx writer (no dependencies)
  js/focus.js           focus timer
  js/chat.js            Ask tab
  js/md.js              safe Markdown for chat answers
  js/life.js            habits and spending
  js/ui.js              icons, sheets, form fields, 12-hour pickers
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
  chat.mjs              /api/chat: streams Ask answers from Claude
  materials.mjs         /api/materials: course files for Ask
  owner.mjs             /api/owner: the Ask key for your devices
  lib/chatreq.mjs       builds the Claude request (unit tested)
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
- The focus timer can't ring while Paced is closed on iPhone (iOS doesn't let web apps schedule alarms). Keep it open; the screen stays on while a session runs.
- Uploads are limited to 5.5 MB per file by Netlify. Split big PDFs or export only the chapters you need.
