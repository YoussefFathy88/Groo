// Stroke icon paths (24x24 viewBox), shared by nav and habits. Matches the design canvas.
export const ICONS = {
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  person: 'M12 4a4 4 0 1 1 0 8a4 4 0 0 1 0-8M4 21c1-4 4.5-6 8-6s7 2 8 6',
  mosque: 'M3 21h18M5 21v-6a7 7 0 0 1 14 0v6M12 4v4M10 21v-3a2 2 0 0 1 4 0v3M12 4l1.5-1.5',
  book: 'M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5zM5 19.5A1.5 1.5 0 0 0 6.5 21H19M9 7.5h6M9 11h4',
  dumbbell: 'M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11',
  mail: 'M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5zM3.5 6l8.5 7 8.5-7',
  logout: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10',
  check: 'M20 6L9 17l-5-5',
  sprout: 'M12 21v-9M12 12c0-4 3-7 8-7 0 5-3 8-8 7zM12 14c0-3-2.5-5.5-7-5.5 0 4 2.5 6.5 7 5.5z',
  // Habit icons (Add habit canvas).
  read: 'M2 5.5c3-1 6.5-1 10 1.5 3.5-2.5 7-2.5 10-1.5v13c-3-1-6.5-1-10 1.5-3.5-2.5-7-2.5-10-1.5zM12 7v13',
  walk: 'M13.5 5.5a1.5 1.5 0 1 0 0-.01M9 21l2.5-6.5 3 3V21M8 12l2-4h4l2.5 3 2.5.5M11.5 14.5L13 8',
  moon: 'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z',
  drop: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z',
  sun: 'M12 8a4 4 0 1 1 0 8a4 4 0 0 1 0-8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  pen: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  cap: 'M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5',
  leaf: 'M5 19c0-9 6-14 15-14 0 9-5 15-14 15zM5 19l8-8',
  // UI icons.
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  // Points to the start side in LTR; flip with scaleX(-1) in RTL.
  back: 'M15 5l-7 7 7 7',
  forward: 'M9 5l7 7-7 7',
  // Tasks tab (2026-11-29): a list with checks.
  checklist:
    'M4 6.5l1.5 1.5L8.5 5M4 12.5l1.5 1.5 3-3M4 18.5l1.5 1.5 3-3M11.5 7h8.5M11.5 13h8.5M11.5 19h8.5',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  // Notes on tasks and habits (2026-12-01): a page with a folded corner and lines.
  notes: 'M6 3h9l4 4v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM15 3v4h4M8.5 12h7M8.5 16h5',
  clock: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18',
  // Sign-in password show / hide (2026-11-29).
  eye: 'M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12zM12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6',
  eyeOff:
    'M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12zM12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6M4 4l16 16',
  // Groups (Slice 2).
  squad:
    'M9 4.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 0 1 0-7M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M17.5 6.5a2.5 2.5 0 1 1 0 5M17 14.5c2.4.2 4 1.8 4.5 4.5',
  clap: 'M7 11v9H4v-9zM7 11l4-8a2 2 0 0 1 2 2v4h5.5a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.3 20H7',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  trophy: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3',
  share: 'M12 15V3M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7',
  copy: 'M9 9h10v12H9zM5 15V3h10',
  invite: 'M10 4a4 4 0 1 1 0 8a4 4 0 0 1 0-8M3 21c1-4 3.5-6 7-6s6 2 7 6M19 8v6M16 11h6',
  // Fun add box (2026-12-01, 2A): send arrow (points to the end side in LTR) and Groo's guess sparkle.
  arrow: 'M5 12h14M13 6l6 6-6 6',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z',
} as const;

export type IconName = keyof typeof ICONS;
