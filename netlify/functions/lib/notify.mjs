// Pure notification logic, kept free of Netlify APIs so it can be unit tested.
const HOUR = 3600000;
const DAY = 24 * HOUR;

export function cairoParts(ms, tz = 'Africa/Cairo') {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit',
  }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { dateKey: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

export function fmtDue(ms, tz = 'Africa/Cairo') {
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(ms));
}

function left(ms) {
  const h = Math.round(ms / HOUR);
  if (h >= 48) return `${Math.round(h / 24)} days left`;
  if (h >= 1) return `${h}h left`;
  return 'less than an hour left';
}

/**
 * Works out which notifications a user should get right now and updates the
 * user's state in place (seen, sent, lastDigest). Returns the messages sent.
 */
export async function processUser(u, { now, fetchFeed, fetchMail, send, tz = 'Africa/Cairo' }) {
  const events = [];
  let feedsOk = true;
  for (const url of u.feeds || []) {
    try { events.push(...(await fetchFeed(url))); } catch (e) { feedsOk = false; u.lastError = String(e.message || e); }
  }
  if (feedsOk) u.lastError = null;

  const done = new Set(u.done || []);
  const byUid = new Map();
  for (const d of [...events.filter((e) => e.kind === 'deadline'), ...(u.manual || [])]) {
    if (!done.has(d.uid) && !byUid.has(d.uid)) byUid.set(d.uid, d);
  }
  const deadlines = [...byUid.values()].sort((a, b) => a.due - b.due);
  const settings = u.settings || {};
  const reminders = Array.isArray(settings.reminders) ? settings.reminders : [1440, 180];
  u.sent ||= {};
  const msgs = [];

  // New assignments since the last run. The first run only records what exists.
  const fresh = [];
  if (!Array.isArray(u.seen)) {
    u.seen = deadlines.map((d) => d.uid);
  } else {
    const seen = new Set(u.seen);
    for (const d of deadlines) {
      if (seen.has(d.uid)) continue;
      seen.add(d.uid);
      if (d.due > now) fresh.push(d);
    }
    u.seen = [...seen].slice(-3000);
  }
  if (fresh.length > 3) {
    msgs.push({ title: `${fresh.length} new deadlines`, body: fresh.slice(0, 4).map((d) => `${d.title} (${fmtDue(d.due, tz)})`).join('\n'), tag: 'new-batch' });
  } else {
    for (const d of fresh) {
      msgs.push({ title: `New: ${d.title}`, body: `${d.course ? d.course + ', ' : ''}due ${fmtDue(d.due, tz)}`, tag: `new-${d.uid}` });
    }
  }

  // Reminders before each deadline. A reminder is skipped if we are already
  // more than 90 minutes past its moment (the next, closer one will fire instead).
  for (const d of deadlines) {
    if (d.due <= now) continue;
    for (const r of reminders) {
      const key = `${d.uid}|${r}`;
      const at = d.due - r * 60000;
      if (u.sent[key] || now < at) continue;
      u.sent[key] = d.due;
      if (now - at > 90 * 60000) continue;
      msgs.push({ title: `${d.title}`, body: `${left(d.due - now)}. Due ${fmtDue(d.due, tz)}`, tag: `rem-${d.uid}` });
    }
  }
  for (const [k, due] of Object.entries(u.sent)) if (due < now - 2 * DAY) delete u.sent[k];

  // Morning digest.
  const digestHour = settings.digestHour;
  if (digestHour !== null && digestHour !== undefined && digestHour !== '') {
    const { dateKey, hour } = cairoParts(now, tz);
    if (hour === Number(digestHour) && u.lastDigest !== dateKey) {
      u.lastDigest = dateKey;
      const week = deadlines.filter((d) => d.due > now && d.due < now + 7 * DAY);
      if (week.length) {
        msgs.push({
          title: week.length === 1 ? '1 deadline this week' : `${week.length} deadlines this week`,
          body: week.slice(0, 4).map((d) => `${d.title} (${fmtDue(d.due, tz)})`).join('\n'),
          tag: 'digest',
        });
      }
    }
  }

  if (settings.mailAlerts !== false) msgs.push(...(await mailMessages(u, { fetchMail })));

  const delivered = [];
  for (const m of msgs) {
    const r = await send(u.subscription, { url: '/#deadlines', ...m });
    if (r === 'gone') { u.subscription = null; break; }
    if (r) delivered.push(m);
  }
  return delivered;
}

/** New coursework emails since the last check (only when mail is connected). */
export async function mailMessages(u, { fetchMail }) {
  if (!u.ms?.refresh || !fetchMail) return [];
  let items;
  try {
    items = await fetchMail(u, u.ms.lastSeen);
    u.ms.error = null;
  } catch (e) {
    if (u.ms) u.ms.error = String(e.message || e);
    return [];
  }
  const newer = items.filter((m) => m.received > (u.ms.lastSeen || 0));
  if (!newer.length) return [];
  u.ms.lastSeen = Math.max(...newer.map((m) => m.received));
  const school = newer.filter((m) => m.school);
  if (school.length > 3) {
    return [{ title: `${school.length} new coursework emails`, body: school.slice(0, 4).map((m) => m.subject).join('\n'), tag: 'mail-batch', url: '/#mail' }];
  }
  return school.map((m) => ({ title: `${m.from}: ${m.subject}`.slice(0, 120), body: m.preview.slice(0, 160), tag: `mail-${String(m.id).slice(-24)}`, url: '/#mail' }));
}
