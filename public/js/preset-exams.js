// Fall 2026 final exams, from the Student Zone timetable.
// Shown once as a suggestion while you have no exams added.
export const PRESET_EXAMS = {
  id: 'fall-2026-finals',
  label: 'Fall 2026 finals',
  text: `Monday, 28 Dec, 2026	ENG_101	English for academic purposes	12:15	15:15
Saturday, 2 Jan, 2027	MTH103	Discrete Mathematics	08:45	11:45
Tuesday, 5 Jan, 2027	MTH100	Calculus	08:45	11:45
Saturday, 9 Jan, 2027	CS100x	Introduction To Information Technology	08:45	11:45
Thursday, 14 Jan, 2027	CS101x	Fundamentals Of Computing I	08:45	12:45
Monday, 18 Jan, 2027	PHY103x	Fundamentals Of Electronics	08:45	11:45`,
};

// This term's courses. Each gets its own study tracker, focus log and Ask chat.
export const PRESET_COURSES = [
  { code: 'ENG_101', name: 'English for Academic Purposes' },
  { code: 'MTH103', name: 'Discrete Mathematics' },
  { code: 'MTH100', name: 'Calculus' },
  { code: 'CS100x', name: 'Introduction to Information Technology' },
  { code: 'CS101x', name: 'Fundamentals of Computing I' },
  { code: 'PHY103x', name: 'Fundamentals of Electronics' },
];
