// Decides whether an email looks like coursework. Shared by the app and the server.
export const SCHOOL_RE = /\b(assignments?|deadlines?|due|quiz(zes)?|exams?|midterms?|finals?|submit|submission|project|lab|report|presentation|grades?|moodle|e-learning|sheet|lecture|section|tutorial|attendance|turnitin)\b|تسليم|امتحان|كويز|ميدترم|بروجكت|واجب|شيت|محاضرة|سكشن/i;

export const isCoursework = (subject = '', preview = '', from = '') => SCHOOL_RE.test(`${subject} ${preview}`) || /e-learning|moodle/i.test(from);

export function toItem(m) {
  const subject = m.subject || '(no subject)';
  const from = m.from?.emailAddress?.name || m.from?.emailAddress?.address || '';
  const preview = m.bodyPreview || '';
  return {
    id: m.id, subject, from, preview,
    received: new Date(m.receivedDateTime).getTime(),
    unread: !m.isRead,
    link: m.webLink,
    school: isCoursework(subject, preview, `${from} ${m.from?.emailAddress?.address || ''}`),
  };
}
