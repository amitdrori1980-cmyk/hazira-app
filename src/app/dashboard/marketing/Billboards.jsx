'use client'
// HAZIRA-MKT-BILLBOARDS-V1
// תלייה עירונית: לוח תליית בילבורדים — מועד תלייה (1 ו-15 בכל חודש) × בילבורד → הצגה, סטטוס, הערות.
// נבנה לפי "יומן תליית בילבורדים 2027": לשונית "תליות" (רשימה) + "מבט כללי" (טבלה: שורה למועד, עמודה לבילבורד).
import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { getCached, setCached } from '@/lib/pageCache'

export const BILLBOARDS = ['בצלאל', "צ'רניחובסקי", 'בית הכרם']
export const HANG_STATUSES = ['בתכנון', 'נשלח להדפסה', 'נתלה']
const STATUS_CLS = {
  'בתכנון': 'bg-gray-100 text-gray-600 border-gray-200',
  'נשלח להדפסה': 'bg-yellow-100 text-yellow-800 border-yellow-200',
  'נתלה': 'bg-green-100 text-green-800 border-green-200',
}
const HE_DAYS = ['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת']
const HE_MONTHS = ['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר']

const parts = ds => ds.split('-').map(Number)
const toDs = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
const dayName = ds => { const [y, m, d] = parts(ds); return HE_DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] }
const fmt = ds => { const [y, m, d] = parts(ds); return `${d}.${m}.${String(y).slice(2)}` }
// "תלוי עד": תלייה ב-1 → עד ה-14; תלייה ב-15 → עד סוף החודש (כמו בנוסחה בגיליון)
function hungUntil(ds) {
  const [y, m, d] = parts(ds)
  if (d === 1) return toDs(y, m, 14)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return toDs(y, m, last)
}
const todayStr = () => new Date().toLocaleDateString('en-CA')

export default function Billboards() {
  const [rows, setRows] = useState([])
  const [shows, setShows] = useState([])      // שמות הצגות מהיומן להשלמה אוטומטית
  const [loading, setLoading] = useState(true)
  const [view, setView] = useState('grid')    // grid | list
  const [showPast, setShowPast] = useState(false)
  const [genYear, setGenYear] = useState(String(new Date().getFullYear() + (new Date().getMonth() >= 10 ? 1 : 0)))
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [openMonths, setOpenMonths] = useState({})

  useEffect(() => { load() }, [])
  async function load() {
    const cached = getCached('mkt:billboards')
    if (cached) { setRows(cached.rows); setShows(cached.shows); setLoading(false) }
    const [{ data, error }, { data: ev }] = await Promise.all([
      supabase.from('billboard_hangings').select('*').order('hang_date').order('billboard'),
      supabase.from('events').select('title').eq('type', 'show').is('deleted_at', null).gte('date', toDs(new Date().getFullYear(), 1, 1)),
    ])
    if (error) { alert('שגיאה בטעינת התליות: ' + error.message); setLoading(false); return }
    const names = [...new Set((ev || []).map(e => (e.title || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'he'))
    setCached('mkt:billboards', { rows: data || [], shows: names })
    setRows(data || [])
    setShows(names)
    setLoading(false)
  }

  // יצירת מועדים: 1 ו-15 בכל חודש של השנה, לכל בילבורד — מדלג על קיימים
  async function generateYear() {
    const y = Number(genYear)
    if (!y || y < 2024 || y > 2100) return
    const have = new Set(rows.map(r => r.hang_date + '|' + r.billboard))
    const toInsert = []
    for (let m = 1; m <= 12; m++) for (const d of [1, 15]) for (const b of BILLBOARDS) {
      const ds = toDs(y, m, d)
      if (!have.has(ds + '|' + b)) toInsert.push({ hang_date: ds, billboard: b, show: '', status: 'בתכנון', notes: '' })
    }
    if (!toInsert.length) { setMsg(`כל המועדים של ${y} כבר קיימים`); return }
    setBusy(true)
    const { data, error } = await supabase.from('billboard_hangings').insert(toInsert).select()
    setBusy(false)
    if (error) { alert('שגיאה ביצירת מועדים: ' + error.message); return }
    const next = [...rows, ...(data || [])].sort((a, b) => a.hang_date.localeCompare(b.hang_date) || a.billboard.localeCompare(b.billboard))
    setRows(next); setCached('mkt:billboards', { rows: next, shows })
    setMsg(`נוצרו ${toInsert.length} תליות לשנת ${y}`)
  }

  async function update(id, patch) {
    setRows(prev => prev.map(r => r.id === id ? { ...r, ...patch } : r))
    const { error } = await supabase.from('billboard_hangings').update(patch).eq('id', id)
    if (error) alert('שגיאה בשמירה: ' + error.message)
  }
  async function cycleStatus(r) {
    const i = HANG_STATUSES.indexOf(r.status)
    await update(r.id, { status: HANG_STATUSES[(i + 1) % HANG_STATUSES.length] })
  }
  async function removeDate(ds) {
    const ids = rows.filter(r => r.hang_date === ds).map(r => r.id)
    const { error } = await supabase.from('billboard_hangings').delete().in('id', ids)
    if (error) { alert('שגיאה במחיקה: ' + error.message); return }
    const next = rows.filter(r => r.hang_date !== ds)
    setRows(next); setCached('mkt:billboards', { rows: next, shows })
  }

  // מועדים (תאריכים ייחודיים) — עבר מוסתר כברירת מחדל
  const today = todayStr()
  const dates = useMemo(() => {
    const all = [...new Set(rows.map(r => r.hang_date))].sort()
    return showPast ? all : all.filter(ds => hungUntil(ds) >= today)
  }, [rows, showPast, today])
  const pastCount = useMemo(() => [...new Set(rows.map(r => r.hang_date))].filter(ds => hungUntil(ds) < today).length, [rows, today])
  const cell = (ds, b) => rows.find(r => r.hang_date === ds && r.billboard === b)
  const months = useMemo(() => {
    const g = []
    dates.forEach(ds => { const k = ds.slice(0, 7); let m = g.find(x => x.key === k); if (!m) { m = { key: k, label: `${HE_MONTHS[+ds.slice(5, 7) - 1]} ${ds.slice(0, 4)}`, dates: [] }; g.push(m) } m.dates.push(ds) })
    return g
  }, [dates])
  const isOpen = k => openMonths[k] ?? (k === today.slice(0, 7) || k === dates[0]?.slice(0, 7))

  if (loading) return <div className="text-center text-gray-400 py-8">טוען...</div>

  // פונקציות רינדור (לא קומפוננטות) — כדי שהשדות לא יאבדו פוקוס בכל הקלדה
  const renderStatus = r => (
    <button onClick={() => cycleStatus(r)} title="לחיצה מחליפה סטטוס"
      className={`text-[11px] px-2 py-0.5 rounded-full border whitespace-nowrap ${STATUS_CLS[r.status] || STATUS_CLS['בתכנון']}`}>{r.status || 'בתכנון'}</button>
  )
  const renderShow = (r, compact) => (
    <input list="billboard-shows" value={r.show || ''} onChange={e => update(r.id, { show: e.target.value })} placeholder="הצגה..." dir="rtl"
      className={`w-full ${compact ? 'text-[12px]' : 'text-[13px]'} px-2 py-1 border border-gray-200 rounded-lg bg-gray-50 outline-none focus:border-[#E0197D] focus:bg-white text-right`} />
  )

  return (
    <div>
      <datalist id="billboard-shows">{shows.map(s => <option key={s} value={s} />)}</datalist>

      <div className="flex items-center justify-between gap-3 mb-3 flex-wrap flex-row-reverse">
        <div className="flex items-center gap-2 flex-row-reverse">
          <div className="flex rounded-lg border border-gray-200 overflow-hidden text-[12px]">
            <button onClick={() => setView('grid')} className={`px-3 py-1.5 ${view === 'grid' ? 'bg-[#E0197D] text-white' : 'text-gray-600 hover:bg-gray-50'}`}>מבט כללי</button>
            <button onClick={() => setView('list')} className={`px-3 py-1.5 ${view === 'list' ? 'bg-[#E0197D] text-white' : 'text-gray-600 hover:bg-gray-50'}`}>רשימה</button>
          </div>
          {pastCount > 0 && (
            <button onClick={() => setShowPast(v => !v)} className="text-[12px] text-gray-500 hover:text-[#E0197D]">
              {showPast ? 'הסתר עבר' : `הצג עבר (${pastCount})`}
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 flex-row-reverse">
          <input value={genYear} onChange={e => setGenYear(e.target.value)} className="w-20 text-[12px] px-2 py-1.5 border border-gray-200 rounded-lg text-center outline-none focus:border-[#E0197D]" />
          <button onClick={generateYear} disabled={busy}
            className="text-[12px] px-3 py-1.5 rounded-lg border border-[#E0197D] text-[#E0197D] hover:bg-[#FCE4F3] disabled:opacity-50 flex items-center gap-1">
            <i className="ti ti-calendar-plus" style={{ fontSize: 14 }} /> צור מועדים לשנה
          </button>
        </div>
      </div>
      {msg && <div className="text-[12px] text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2 mb-3 text-right">{msg}</div>}
      <p className="text-[11px] text-gray-400 mb-3 text-right">תלייה ב-1 בחודש תלויה עד ה-14; תלייה ב-15 — עד סוף החודש. לחיצה על הסטטוס מחליפה: בתכנון → נשלח להדפסה → נתלה.</p>

      {dates.length === 0 && <div className="text-center text-[13px] text-gray-400 py-8">אין מועדי תלייה — לחץ "צור מועדים לשנה"</div>}

      {/* ---- מבט כללי: שורה למועד, עמודה לבילבורד ---- */}
      {view === 'grid' && dates.length > 0 && months.map(mo => (
        <div key={mo.key} className="mb-3">
          <button onClick={() => setOpenMonths(p => ({ ...p, [mo.key]: !isOpen(mo.key) }))}
            className="w-full flex items-center justify-between flex-row-reverse bg-gray-50 border border-gray-200 rounded-xl px-4 py-2 hover:bg-gray-100">
            <span className="flex items-center gap-2 flex-row-reverse text-[13px] font-semibold text-gray-800">
              <i className={`ti ${isOpen(mo.key) ? 'ti-chevron-down' : 'ti-chevron-left'} text-gray-500`} style={{ fontSize: 14 }} />{mo.label}
            </span>
            <span className="text-[11px] text-gray-500">{mo.dates.length} מועדים · {rows.filter(r => r.hang_date.startsWith(mo.key) && r.status === 'נתלה').length}/{rows.filter(r => r.hang_date.startsWith(mo.key)).length} נתלו</span>
          </button>
          {isOpen(mo.key) && (
            <div className="mt-2 bg-white border border-gray-100 rounded-xl overflow-x-auto">
              <table className="w-full text-[12px]" dir="rtl">
                <thead>
                  <tr className="bg-gray-50 text-gray-500">
                    <th className="text-right px-3 py-2 font-medium whitespace-nowrap">תאריך תלייה</th>
                    <th className="text-right px-2 py-2 font-medium">יום</th>
                    <th className="text-right px-2 py-2 font-medium whitespace-nowrap">תלוי עד</th>
                    {BILLBOARDS.map(b => <th key={b} className="text-right px-3 py-2 font-medium min-w-[180px]">{b}</th>)}
                    <th className="w-8"></th>
                  </tr>
                </thead>
                <tbody>
                  {mo.dates.map(ds => (
                    <tr key={ds} className={`border-t border-gray-50 ${hungUntil(ds) < today ? 'opacity-60' : ''}`}>
                      <td className="px-3 py-2 font-semibold text-gray-800 whitespace-nowrap">{fmt(ds)}</td>
                      <td className="px-2 py-2 text-gray-500">{dayName(ds)}</td>
                      <td className="px-2 py-2 text-gray-500 whitespace-nowrap">{fmt(hungUntil(ds))}</td>
                      {BILLBOARDS.map(b => { const r = cell(ds, b); return (
                        <td key={b} className="px-2 py-1.5 align-top">
                          {r ? (
                            <div className="flex flex-col gap-1">
                              {renderShow(r, true)}
                              <div className="flex items-center gap-1.5 flex-row-reverse justify-end">
                                {renderStatus(r)}
                                <input value={r.notes || ''} onChange={e => update(r.id, { notes: e.target.value })} placeholder="הערות" dir="rtl"
                                  className="flex-1 min-w-0 text-[11px] px-2 py-0.5 border border-transparent hover:border-gray-200 rounded bg-transparent outline-none focus:border-[#E0197D] text-right text-gray-500" />
                              </div>
                            </div>
                          ) : <span className="text-gray-300">—</span>}
                        </td>
                      ) })}
                      <td className="px-1 py-2 text-center">
                        {hungUntil(ds) >= today && rows.filter(r => r.hang_date === ds).every(r => !r.show && r.status === 'בתכנון') && (
                          <button onClick={() => removeDate(ds)} title="מחק מועד ריק" className="text-gray-300 hover:text-red-500"><i className="ti ti-trash" style={{ fontSize: 13 }} /></button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}

      {/* ---- רשימה: שורה לכל תלייה (כמו לשונית "תליות") ---- */}
      {view === 'list' && dates.length > 0 && (
        <div className="bg-white border border-gray-100 rounded-xl overflow-x-auto">
          <table className="w-full text-[12px]" dir="rtl">
            <thead>
              <tr className="bg-gray-50 text-gray-500">
                {['תאריך תלייה', 'יום', 'בילבורד', 'הצגה', 'תלוי עד', 'סטטוס', 'הערות'].map(h => <th key={h} className="text-right px-3 py-2 font-medium whitespace-nowrap">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {dates.flatMap(ds => BILLBOARDS.map(b => cell(ds, b)).filter(Boolean)).map(r => (
                <tr key={r.id} className={`border-t border-gray-50 ${hungUntil(r.hang_date) < today ? 'opacity-60' : ''}`}>
                  <td className="px-3 py-1.5 font-semibold text-gray-800 whitespace-nowrap">{fmt(r.hang_date)}</td>
                  <td className="px-3 py-1.5 text-gray-500">{dayName(r.hang_date)}</td>
                  <td className="px-3 py-1.5 text-gray-700 whitespace-nowrap">{r.billboard}</td>
                  <td className="px-3 py-1.5 min-w-[200px]">{renderShow(r, true)}</td>
                  <td className="px-3 py-1.5 text-gray-500 whitespace-nowrap">{fmt(hungUntil(r.hang_date))}</td>
                  <td className="px-3 py-1.5">{renderStatus(r)}</td>
                  <td className="px-3 py-1.5 min-w-[160px]">
                    <input value={r.notes || ''} onChange={e => update(r.id, { notes: e.target.value })} placeholder="הערות" dir="rtl"
                      className="w-full text-[12px] px-2 py-1 border border-gray-200 rounded-lg bg-gray-50 outline-none focus:border-[#E0197D] text-right" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
