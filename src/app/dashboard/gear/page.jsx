'use client'
import { useState, useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import EquipmentContent from '../equipment/EquipmentContent'
import StorageContent from '../storage/StorageContent'
// HAZIRA-GEAR-BOARDLAYOUTS-V4

// פריסות פיזיות של הארונות. key = הערך שנשמר ב-DB (עמודת cell), label = מה שמוצג.
// col/row = מיקום ברשת (משמאל לימין, מלמעלה למטה), rowSpan = כמה שורות התא תופס.
const LAYOUTS = {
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

export default function GearPage() {
  const [tab, setTab] = useState('equipment')
  const tabBtn = (id, label) => (
    <button onClick={() => setTab(id)}
      className={`text-[13px] px-4 py-1.5 rounded-lg font-medium transition-colors ${tab === id ? 'bg-[#E0197D] text-white' : 'text-gray-500 hover:text-[#E0197D]'}`}>
      {label}
    </button>
  )
  return (
    <div>
      <div className="flex gap-2 mb-4 border-b border-gray-100 pb-2 flex-wrap">
        {tabBtn('equipment', 'ציוד')}
        {tabBtn('storage', 'אחסון')}
        {tabBtn('japan', 'יפן')}
        {tabBtn('aya', 'איה')}
        {tabBtn('napa', 'נאפה')}
      </div>
      {tab === 'equipment' && <EquipmentContent />}
      {tab === 'storage' && <StorageContent />}
      {tab === 'japan' && <BoardContent label="יפן" rowsTable="japan_rows" cellsTable="japan_cells" layout={LAYOUTS.japan} />}
      {tab === 'aya' && <BoardContent label="איה" rowsTable="aya_rows" cellsTable="aya_cells" layout={LAYOUTS.aya} />}
      {tab === 'napa' && <BoardContent label="נאפה" rowsTable="napa_rows" cellsTable="napa_cells" layout={LAYOUTS.napa} />}
    </div>
  )
}

function BoardContent({ label, rowsTable, cellsTable, layout }) {
  const CELLS = layout.cells
  const cellLabel = key => (CELLS.find(c => c.key === key)?.label ?? String(key))
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [openCell, setOpenCell] = useState(null)
  const [cellMeta, setCellMeta] = useState({})
  const dirty = useRef(new Set())

  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true)
    const { data, error } = await supabase.from(rowsTable).select('*').order('position', { ascending: true })
    if (error) alert('שגיאה בטעינה: ' + error.message)
    setRows(data || [])
    const { data: meta } = await supabase.from(cellsTable).select('*')
    const m = {}
    ;(meta || []).forEach(c => { m[c.cell] = c.updated_at })
    setCellMeta(m)
    setLoading(false)
  }

  function cellRows(cell) {
    return rows.filter(r => r.cell === cell)
  }

  async function addRow(cell) {
    const pos = cellRows(cell).reduce((m, r) => Math.max(m, r.position || 0), 0) + 1
    const { data, error } = await supabase.from(rowsTable).insert({ cell, content: '', position: pos }).select().single()
    if (error) { alert('שגיאה בהוספת שורה: ' + error.message); return }
    if (data) { setRows(prev => [...prev, data]); touchCell(cell) }
  }

  async function deleteRow(id) {
    const row = rows.find(r => r.id === id)
    await supabase.from(rowsTable).delete().eq('id', id)
    setRows(prev => prev.filter(r => r.id !== id))
    if (row) touchCell(row.cell)
  }

  function changeRow(id, content) {
    dirty.current.add(id)
    setRows(prev => prev.map(r => r.id === id ? { ...r, content } : r))
  }

  async function saveRow(id, content) {
    if (!dirty.current.has(id)) return
    dirty.current.delete(id)
    const row = rows.find(r => r.id === id)
    await supabase.from(rowsTable).update({ content }).eq('id', id)
    if (row) touchCell(row.cell)
  }

  async function touchCell(cell) {
    const now = new Date().toISOString()
    setCellMeta(prev => ({ ...prev, [cell]: now }))
    await supabase.from(cellsTable).upsert({ cell, updated_at: now }, { onConflict: 'cell' })
  }

  function fmtUpdated(ts) {
    return new Date(ts).toLocaleDateString('he-IL')
  }

  if (loading) return <div className="text-center text-gray-400 py-8">טוען...</div>

  // ---- Cell view: editable row list ----
  if (openCell) {
    const list = cellRows(openCell)
    return (
      <div className="max-w-2xl">
        <div className="flex items-center justify-between mb-4 flex-row-reverse">
          <button onClick={() => setOpenCell(null)}
            className="flex items-center gap-1.5 text-[13px] text-gray-500 hover:text-[#E0197D]">
            <i className="ti ti-chevron-right" style={{fontSize:16}}/> חזרה
          </button>
          <div className="text-[15px] font-semibold text-gray-800">{label} {cellLabel(openCell)}</div>
        </div>
        <div className="bg-white border border-gray-100 rounded-xl overflow-hidden">
          {list.length === 0 && (
            <div className="text-center text-[13px] text-gray-400 py-6">אין שורות עדיין</div>
          )}
          {list.map((r, i) => (
            <div key={r.id} className="flex items-center gap-2 px-3 py-2 border-b border-gray-50 last:border-0 flex-row-reverse">
              <span className="text-[12px] text-gray-300 w-5 text-center flex-shrink-0">{i + 1}</span>
              <input value={r.content || ''}
                onChange={e => changeRow(r.id, e.target.value)}
                onBlur={e => saveRow(r.id, e.target.value)}
                placeholder="טקסט חופשי..."
                className="flex-1 text-[13px] px-3 py-1.5 border border-gray-200 rounded-lg bg-gray-50 outline-none focus:border-[#E0197D] text-right"/>
              <button onClick={() => deleteRow(r.id)}
                className="text-gray-300 hover:text-red-500 p-1 flex-shrink-0">
                <i className="ti ti-trash" style={{fontSize:14}}/>
              </button>
            </div>
          ))}
          <button onClick={() => addRow(openCell)}
            className="w-full py-3 text-[13px] text-gray-400 hover:text-[#E0197D] hover:bg-[#FCE4F3] transition-colors flex items-center justify-center gap-1">
            <i className="ti ti-plus" style={{fontSize:14}}/> הוסף שורה
          </button>
        </div>
      </div>
    )
  }

  // ---- Grid view: tiles placed by the physical cabinet layout (left-to-right) ----
  return (
    <div className="grid gap-2 md:gap-3 max-w-3xl auto-rows-[6rem] md:auto-rows-[8rem]" dir="ltr"
      style={{ gridTemplateColumns: layout.cols }}>
      {CELLS.map(c => {
        const count = cellRows(c.key).length
        return (
          <button key={c.key} onClick={() => setOpenCell(c.key)} dir="rtl"
            style={{ gridColumn: c.colSpan ? `${c.col} / span ${c.colSpan}` : c.col, gridRow: c.rowSpan ? `${c.row} / span ${c.rowSpan}` : c.row }}
            className="bg-white border-2 border-gray-200 rounded-2xl h-full px-1 flex flex-col items-center justify-center text-center hover:border-[#E0197D] hover:bg-gray-50 transition-colors">
            <div className="text-[13px] md:text-[16px] font-semibold text-gray-800">{label} {c.label}</div>
            <div className="text-[10px] md:text-[11px] text-gray-400 mt-0.5 md:mt-1">{count} שורות</div>
            {cellMeta[c.key] && (
              <div className="text-[8px] md:text-[10px] text-gray-700 mt-0.5 md:mt-1 leading-tight break-words">תאריך עדכון: {fmtUpdated(cellMeta[c.key])}</div>
            )}
          </button>
        )
      })}
    </div>
  )
}
