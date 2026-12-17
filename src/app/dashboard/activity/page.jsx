'use client'
// HAZIRA-ACTIVITY-LOG-V1
// יומן פעולות: מה השתנה, מתי, ודרך מי (כרגע: פעולות שנעשו דרך Claude במחבר ה-MCP)
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

const ACTION_LABEL = { create: 'יצירה', update: 'עדכון', assign: 'שיבוץ', move: 'העברה', delete: 'מחיקה', send: 'שליחה' }
const ACTION_CLS = {
  create: 'bg-green-100 text-green-800', update: 'bg-blue-100 text-blue-800', assign: 'bg-yellow-100 text-yellow-800',
  move: 'bg-purple-100 text-purple-800', delete: 'bg-red-100 text-red-800', send: 'bg-pink-100 text-pink-800',
}
const fmtTs = ts => new Date(ts).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })

export default function ActivityPage() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(null)
  const [filter, setFilter] = useState('')

  useEffect(() => { load() }, [])
  async function load() {
    setLoading(true)
    const { data, error } = await supabase.from('activity_log').select('*').order('created_at', { ascending: false }).limit(300)
    if (error) alert('שגיאה בטעינת יומן הפעולות: ' + error.message)
    setRows(data || [])
    setLoading(false)
  }

  const shown = filter ? rows.filter(r => (r.summary || '').includes(filter) || (r.tool || '').includes(filter)) : rows

  return (
    <div className="max-w-3xl">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-xl font-bold text-gray-800">יומן פעולות</h1>
          <p className="text-[12px] text-gray-500">כל שינוי שנעשה דרך Claude (מחבר MCP): מה, מתי, ועל מה</p>
        </div>
        <button onClick={load} className="text-[12px] text-gray-500 hover:text-[#E0197D]"><i className="ti ti-refresh" /> רענן</button>
      </div>
      <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="סינון..." className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm mb-3" />
      {loading && <p className="text-center text-gray-400 text-sm py-6">טוען...</p>}
      {!loading && !shown.length && <p className="text-center text-gray-400 text-sm py-6">אין פעולות ביומן</p>}
      <div className="space-y-2">
        {shown.map(r => (
          <div key={r.id} className="bg-white border border-gray-100 rounded-xl p-3">
            <button onClick={() => setOpen(open === r.id ? null : r.id)} className="w-full text-right flex items-start gap-3">
              <span className={`text-[10px] px-2 py-0.5 rounded-full shrink-0 mt-0.5 ${ACTION_CLS[r.action] || 'bg-gray-100 text-gray-700'}`}>{ACTION_LABEL[r.action] || r.action}</span>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] text-gray-800">{r.summary}</p>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  {fmtTs(r.created_at)} · <span className="text-[#E0197D]">דרך Claude</span> · {r.tool}
                </p>
              </div>
              <i className={`ti ${open === r.id ? 'ti-chevron-up' : 'ti-chevron-down'} text-gray-300 shrink-0`} style={{ fontSize: 14 }} />
            </button>
            {open === r.id && r.details && (
              <pre dir="ltr" className="mt-2 text-[10px] text-gray-600 bg-gray-50 rounded-lg p-2 overflow-x-auto whitespace-pre-wrap">{JSON.stringify(r.details, null, 2)}</pre>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
