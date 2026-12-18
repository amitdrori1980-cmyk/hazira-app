'use client'
import { useState, useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import EquipmentContent from '../equipment/EquipmentContent'
import StorageContent from '../storage/StorageContent'
import { getCached, setCached } from '@/lib/pageCache'
// HAZIRA-GEAR-INLINE-V8
import { LAYOUTS, BOARDS, WALL_LAYOUTS, WALL_BOARDS, CONTAINERS } from './layouts'

export default function GearPage() {
  const [tab, setTab] = useState('equipment')
  const [jumpCell, setJumpCell] = useState(null)
  function openBoardCell(boardId, key) {
    setJumpCell({ boardId, key })
    setTab(WALL_BOARDS.some(w => w.id === boardId) ? 'containers' : boardId)
  }
  const tabBtn = (id, label) => (
    <button onClick={() => { setJumpCell(null); setTab(id) }}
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
        {tabBtn('containers', 'מכולות')}
      </div>
      {tab === 'equipment' && <EquipmentContent />}
      {tab === 'storage' && <StorageContent onOpenBoardCell={openBoardCell} />}
      {tab === 'containers' && <ContainersContent jump={jumpCell && WALL_BOARDS.some(w => w.id === jumpCell.boardId) ? jumpCell : null} />}
      {BOARDS.map(b => tab === b.id && (
        <BoardContent key={b.id} label={b.label} rowsTable={b.rowsTable} cellsTable={b.cellsTable} layout={LAYOUTS[b.id]}
          initialCell={jumpCell?.boardId === b.id ? jumpCell.key : null} />
      ))}
    </div>
  )
}

// ---- מכולות: בחירת מכולה → קיר → לוח התאים של הקיר ----
function ContainersContent({ jump }) {
  const initialWall = jump ? WALL_BOARDS.find(w => w.id === jump.boardId) : null
  const [containerId, setContainerId] = useState(initialWall?.containerId || CONTAINERS[0].id)
  const [wallId, setWallId] = useState(initialWall?.id || CONTAINERS[0].walls[0].id)
  const container = CONTAINERS.find(c => c.id === containerId) || CONTAINERS[0]
  const wall = WALL_BOARDS.find(w => w.id === wallId) || WALL_BOARDS[0]
  const pick = (cid) => { const c = CONTAINERS.find(x => x.id === cid); setContainerId(cid); setWallId(c.walls[0].id) }
  const chip = (active, label, onClick) => (
    <button onClick={onClick}
      className={`text-[12px] px-3 py-1 rounded-full border transition-colors ${active ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400'}`}>
      {label}
    </button>
  )
  return (
    <div>
      <div className="flex items-center gap-2 mb-2 flex-wrap">
        {CONTAINERS.map(c => chip(c.id === containerId, c.label, () => pick(c.id)))}
      </div>
      {container.walls.length > 1 && (
        <div className="flex items-center gap-2 mb-4 flex-wrap">
          {container.walls.map(w => chip(w.id === wallId, w.label, () => setWallId(w.id)))}
        </div>
      )}
      <p className="text-[11px] text-gray-400 mb-3">
        {containerId === 'blue' ? 'מבט מהכניסה: ימין / שמאל / הקיר הרחוק. הכניסה למטה.' : 'התאים מסודרים כמו במכולה: ימין = ליד הכניסה בקיר ימין, שמאל = עומק המכולה בקיר שמאל.'}
      </p>
      <BoardContent key={wallId} label={wall.label.split(' · ')[1] || wall.label} rowsTable="container_rows" cellsTable="container_cells"
        layout={WALL_LAYOUTS[wallId]} scope={{ col: 'wall', val: wallId }}
        initialCell={jump && jump.boardId === wallId ? jump.key : null} />
    </div>
  )
}

function BoardContent({ label, rowsTable, cellsTable, layout, initialCell = null, scope = null }) {
  // scope: סינון לפי עמודה (למשל { col: 'wall', val: 'red-left' }) כשכמה לוחות חולקים טבלה אחת
  const sc = q => (scope ? q.eq(scope.col, scope.val) : q)
  const withScope = obj => (scope ? { ...obj, [scope.col]: scope.val } : obj)
  const cacheKey = 'board:' + rowsTable + (scope ? ':' + scope.val : '')
  const CELLS = layout.cells
  const cellLabel = key => (CELLS.find(c => c.key === key)?.label ?? String(key))
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [openCell, setOpenCell] = useState(initialCell)
  const [cellMeta, setCellMeta] = useState({})
  const dirty = useRef(new Set())

  useEffect(() => { load() }, [])

  async function load() {
    const cached = getCached(cacheKey)
    if (cached) { setRows(cached.rows); setCellMeta(cached.m); setLoading(false) } else setLoading(true)
    const [{ data, error }, { data: meta }] = await Promise.all([
      sc(supabase.from(rowsTable).select('*')).order('position', { ascending: true }),
      sc(supabase.from(cellsTable).select('*')),
    ])
    if (error) alert('שגיאה בטעינה: ' + error.message)
    const m = {}
    ;(meta || []).forEach(c => { m[c.cell] = c.updated_at })
    setCached(cacheKey, { rows: data || [], m })
    setRows(data || [])
    setCellMeta(m)
    setLoading(false)
  }

  function cellRows(cell) {
    return rows.filter(r => r.cell === cell)
  }

  async function addRow(cell) {
    const pos = cellRows(cell).reduce((m, r) => Math.max(m, r.position || 0), 0) + 1
    const { data, error } = await supabase.from(rowsTable).insert(withScope({ cell, content: '', position: pos })).select().single()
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
    await supabase.from(cellsTable).upsert(withScope({ cell, updated_at: now }), { onConflict: scope ? `${scope.col},cell` : 'cell' })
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

  // ---- Grid view: tiles placed by the physical layout ----
  // layout.inline = הכל בשכבה אחת: כותרת התא למעלה והפירוט מתחתיה (לחיצה פותחת עריכה)
  const inline = !!layout.inline
  return (
    <div className={`grid gap-2 md:gap-3 max-w-3xl ${inline ? 'auto-rows-auto items-stretch' : 'auto-rows-[6rem] md:auto-rows-[8rem]'}`} dir={layout.dir || 'ltr'}
      style={{ gridTemplateColumns: layout.cols }}>
      {CELLS.map(c => {
        const list = cellRows(c.key)
        const count = list.length
        const title = layout.tileLabelOnly ? c.label : `${label} ${c.label}`
        if (inline) return (
          <button key={c.key} onClick={() => setOpenCell(c.key)} dir="rtl"
            style={{ gridColumn: c.colSpan ? `${c.col} / span ${c.colSpan}` : c.col, gridRow: c.rowSpan ? `${c.row} / span ${c.rowSpan}` : c.row }}
            className="bg-white border-2 border-gray-200 rounded-2xl h-full min-h-[5rem] px-2.5 py-2 flex flex-col text-right hover:border-[#E0197D] hover:bg-gray-50 transition-colors">
            <div className="text-[12px] md:text-[13px] font-semibold text-gray-800 leading-tight border-b border-gray-100 pb-1 mb-1.5">{title}</div>
            {count === 0 && <div className="text-[11px] text-gray-300">ריק</div>}
            <ul className="space-y-0.5">
              {list.map(r => r.content?.trim() && (
                <li key={r.id} className="text-[11px] md:text-[12px] text-gray-700 leading-snug break-words">{r.content}</li>
              ))}
            </ul>
            {cellMeta[c.key] && <div className="text-[9px] text-gray-400 mt-auto pt-1.5">עודכן {fmtUpdated(cellMeta[c.key])}</div>}
          </button>
        )
        return (
          <button key={c.key} onClick={() => setOpenCell(c.key)} dir="rtl"
            style={{ gridColumn: c.colSpan ? `${c.col} / span ${c.colSpan}` : c.col, gridRow: c.rowSpan ? `${c.row} / span ${c.rowSpan}` : c.row }}
            className="bg-white border-2 border-gray-200 rounded-2xl h-full px-1 flex flex-col items-center justify-center text-center hover:border-[#E0197D] hover:bg-gray-50 transition-colors">
            <div className="text-[13px] md:text-[16px] font-semibold text-gray-800 leading-tight">{title}</div>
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
