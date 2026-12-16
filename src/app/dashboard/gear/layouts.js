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
