// HAZIRA-GEAR-LAYOUTS-V1
// פריסות פיזיות של הארונות. key = הערך שנשמר ב-DB (עמודת cell), label = מה שמוצג.
// col/row = מיקום ברשת (משמאל לימין, מלמעלה למטה), rowSpan/colSpan = כמה שורות/עמודות התא תופס.
export const LAYOUTS = {
  japan: {
    cols: '1fr 1fr 1fr',
    cells: [1,2,3,4,5,6,7,8,9].map(n => ({ key: n, label: String(n), col: ((n-1)%3)+1, row: Math.floor((n-1)/3)+1 })),
  },
  aya: {
    cols: '1fr 1fr 1fr',
    cells: [
      { key: 1, label: 'A', col: 1, row: 1 }, { key: 2, label: 'B', col: 2, row: 1 }, { key: 3, label: 'C', col: 3, row: 1 },
      { key: 4, label: 'D', col: 1, row: 2 }, { key: 5, label: 'E', col: 2, row: 2 }, { key: 6, label: 'F', col: 3, row: 2, rowSpan: 2 },
      { key: 7, label: 'G', col: 1, row: 3 }, { key: 8, label: 'H', col: 2, row: 3 },
    ],
  },
  napa: {
    cols: '2fr 1fr 1fr',
    cells: [
      { key: 8, label: 'מעל', col: 1, row: 1, colSpan: 3 },
      { key: 1, label: 'J', col: 1, row: 2 }, { key: 2, label: 'K', col: 2, row: 2 },
      { key: 3, label: 'L', col: 1, row: 3 }, { key: 4, label: 'M', col: 2, row: 3 }, { key: 7, label: 'P', col: 3, row: 3, rowSpan: 2 },
      { key: 5, label: 'N', col: 1, row: 4 }, { key: 6, label: 'O', col: 2, row: 4 },
    ],
  },
}

// הלוחות שניתן לחפש בהם מתוך טאב "אחסון"
export const BOARDS = [
  { id: 'japan', label: 'יפן',  rowsTable: 'japan_rows', cellsTable: 'japan_cells' },
  { id: 'aya',   label: 'איה',  rowsTable: 'aya_rows',   cellsTable: 'aya_cells' },
  { id: 'napa',  label: 'נאפה', rowsTable: 'napa_rows',  cellsTable: 'napa_cells' },
]

export function cellLabelOf(boardId, key) {
  return LAYOUTS[boardId]?.cells.find(c => c.key === key)?.label ?? String(key)
}

// ===================== מכולות =====================
// HAZIRA-GEAR-CONTAINERS-V1
// כל "קיר" הוא לוח בפני עצמו; כל הקירות נשמרים בטבלה אחת (container_rows) עם עמודת wall.
// הגריד מוצג מימין לשמאל (dir=rtl) בדיוק כמו במסמך: col 1 = הכי ימני.
const L = (key, label, col, row, extra = {}) => ({ key, label, col, row, ...extra })
export const WALL_LAYOUTS = {
  'red-left': {
    dir: 'rtl', tileLabelOnly: true, inline: true, cols: '1fr 1fr 1fr 1fr',
    cells: [
      L(1, 'אחרי המידוף', 1, 1, { rowSpan: 3 }),
      L(2, 'מדפים 1 · עליון', 2, 1), L(3, 'מדפים 1 · אמצע', 2, 2), L(4, 'מדפים 1 · רצפה', 2, 3),
      L(5, 'מדפים 2 · עליון', 3, 1), L(6, 'מדפים 2 · אמצע', 3, 2), L(7, 'מדפים 2 · רצפה', 3, 3),
      L(8, 'מדרגות (כניסה)', 4, 1, { rowSpan: 2 }), L(9, 'כניסה · רצפה', 4, 3),
    ],
  },
  'red-right': {
    dir: 'rtl', tileLabelOnly: true, inline: true, cols: '1fr 1fr 1fr 1fr',
    cells: [
      L(1, 'כניסה', 1, 1, { rowSpan: 3 }),
      L(2, 'מדפים 1 · עליון', 2, 1), L(3, 'מדפים 1 · אמצע', 2, 2), L(4, 'מדפים 1 · רצפה', 2, 3),
      L(5, 'מדפים 2 · עליון', 3, 1), L(6, 'מדפים 2 · אמצע', 3, 2), L(7, 'מדפים 2 · רצפה', 3, 3),
      L(8, 'אחרי המידוף', 4, 1, { rowSpan: 3 }),
    ],
  },
  'red-back': {
    dir: 'rtl', tileLabelOnly: true, inline: true, cols: '1fr',
    cells: [L(1, 'קיר אחורי (מבט מהכניסה)', 1, 1)],
  },
  'blue': {
    dir: 'rtl', tileLabelOnly: true, inline: true, cols: '1fr 1fr 1fr',
    cells: [
      L(1, 'ימין', 1, 1, { rowSpan: 2 }),
      L(2, 'באמצע, בסוף', 2, 1),
      L(3, 'שמאל', 3, 1, { rowSpan: 2 }),
    ],
  },
}

export const CONTAINERS = [
  { id: 'red',  label: 'מכולה אדומה', walls: [
    { id: 'red-left',  label: 'קיר שמאל' },
    { id: 'red-right', label: 'קיר ימין' },
    { id: 'red-back',  label: 'קיר אחורי' },
  ]},
  { id: 'blue', label: 'מכולה כחולה', walls: [
    { id: 'blue', label: 'מבט מהכניסה' },
  ]},
]

// רשימה שטוחה של כל הקירות, באותו מבנה כמו BOARDS, לחיפוש ולכלי ה-MCP
export const WALL_BOARDS = CONTAINERS.flatMap(c => c.walls.map(w => ({
  id: w.id, label: `${c.label} · ${w.label}`, containerId: c.id,
  rowsTable: 'container_rows', cellsTable: 'container_cells',
  scope: { col: 'wall', val: w.id },
})))

// לוח לפי מזהה — ארון או קיר מכולה
export function boardById(id) {
  return BOARDS.find(b => b.id === id) || WALL_BOARDS.find(b => b.id === id) || null
}
export function layoutById(id) {
  return LAYOUTS[id] || WALL_LAYOUTS[id] || null
}
export function anyCellLabel(boardId, key) {
  return layoutById(boardId)?.cells.find(c => c.key === key)?.label ?? String(key)
}
