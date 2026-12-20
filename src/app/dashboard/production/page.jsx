// HAZIRA-PRODINQ-MONTHSCOLLAPSED-V51
// HAZIRA-PRODINQ-JUMPEXPAND-V52
// HAZIRA-PRODINQ-INQMATCH-V53
// HAZIRA-PRODINQ-CHUNKLOAD-V54
// HAZIRA-PRODINQ-EDITSYNC-V55
// HAZIRA-PRODINQ-DAYNAME-TZFIX-V48
// HAZIRA-PRODINQ-REVIEWPRODONLY-V47
// HAZIRA-PRODINQ-CULTREVIEW-ACTIONSONLY-V46
'use client'
import { useEffect, useState, useRef, Fragment } from 'react'
import { useRouter } from 'next/navigation'
import HaziraLogo from '@/components/HaziraLogo'
import { supabase } from '@/lib/supabase'
import { getCached, setCached } from '@/lib/pageCache'
import { getSessionUser, getProfile } from '@/lib/session'
// HAZIRA-PROD-FASTLOAD-V56
import * as XLSX from 'xlsx-js-style'
import ProjectPlansMode from './ProjectPlansMode'
// HAZIRA-PROJPLANS-TAB-V34
// HAZIRA-GENSCHED-SEARCH-V35
// HAZIRA-PRODINQ-IMPORTNOTES-V37
// HAZIRA-PRODINQ-SLOTS14-V38
// HAZIRA-PRODINQ-BULKIMPORT-V39
// HAZIRA-PRODINQ-MOBILE-V40
// HAZIRA-PRODINQ-UNIFIEDREVIEW-V41
// HAZIRA-PRODINQ-CULTREVIEWBTN-V42
// HAZIRA-PRODINQ-REVIEWGHOST-V43
// HAZIRA-PRODINQ-CULTGHOST-V44
// HAZIRA-PRODINQ-REVIEWDELROW-V45

import ProductionInquiries from './InquiriesBoard'
import { HE_MONTHS, fmtDate, STATUSES, getStatus, DAYS, heDayName, VENUES, SLOTS, emptySlots } from './shared'
// HAZIRA-PRODPAGE-SPLIT-V57

function ProductionSchedule({ profile }) {
  const [events, setEvents] = useState([])
  const [crew, setCrew] = useState([])
  const [selectedEvent, setSelectedEvent] = useState('')
  const [schedule, setSchedule] = useState(null)
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [generalFileViewer, setGeneralFileViewer] = useState(null)
  const [importing, setImporting] = useState(false)
  const [showTemplates, setShowTemplates] = useState(false)
  const [templates, setTemplates] = useState([])

  useEffect(() => {
    supabase.from('events').select('id,title,date,venue').order('date').then(({ data }) => setEvents(data || []))
    supabase.from('crew_members').select('id,full_name,role').eq('active',true).order('full_name').then(({ data }) => setCrew(data || []))
  }, [])

  async function importFromExcel(excelRows, fileName) {
    if (!schedule) {
      alert('בחר אירוע וצור לוז תחילה')
      return
    }
    setImporting(true)
    const startOrder = rows.length
    const inserted = []
    for (let i = 0; i < excelRows.length; i++) {
      const r = excelRows[i]
      const { data } = await supabase.from('schedule_rows').insert({
        schedule_id: schedule.id,
        time: r.time, what: r.what, who: r.who, notes: r.notes,
        sort_order: startOrder + i,
      }).select().single()
      if (data) inserted.push(data)
    }
    setRows(prev => [...prev, ...inserted])
    setImporting(false)
    alert(`יובאו ${inserted.length} שורות מ-${fileName}`)
  }

  async function selectEvent(eventId) {
    setSelectedEvent(eventId)
    setSchedule(null); setRows([])
    if (!eventId) return
    setLoading(true)
    const { data: sch } = await supabase.from('schedules').select('*').eq('event_id', eventId).single()
    if (sch) {
      setSchedule(sch)
      const { data: r } = await supabase.from('schedule_rows').select('*').eq('schedule_id', sch.id).order('sort_order')
      setRows(r || [])
    }
    setLoading(false)
  }

  async function createSchedule() {
    if (!selectedEvent) return
    const { data } = await supabase.from('schedules').insert({
      event_id: selectedEvent, status: 'draft', participants: '', visible_to: 'managers',
    }).select().single()
    setSchedule(data); setRows([])
  }

  async function updateSchedule(field, value) {
    if (!schedule) return
    await supabase.from('schedules').update({ [field]: value }).eq('id', schedule.id)
    setSchedule(prev => ({ ...prev, [field]: value }))
  }

  async function loadTemplate(tmpl) {
    if (!window.confirm('טעינת התבנית תחליף את הלוז הנוכחי. להמשיך?')) return
    await supabase.from('schedule_rows').delete().eq('schedule_id', schedule.id)
    const newRows = tmpl.rows.map((r, i) => ({ schedule_id: schedule.id, time: r.time, what: r.what, who: r.who, notes: r.notes, sort_order: i }))
    const { data } = await supabase.from('rundown_rows').insert(newRows).select()
    setRows(data || [])
    setShowTemplates(false)
  }

  async function addRow() {
    if (!schedule) return
    const { data } = await supabase.from('schedule_rows').insert({
      schedule_id: schedule.id, time: '', what: '', who: '', notes: '', sort_order: rows.length,
    }).select().single()
    if (data) setRows(prev => [...prev, data])
  }

  async function updateRow(rowId, field, value) {
    setRows(prev => prev.map(r => r.id === rowId ? { ...r, [field]: value } : r))
    await supabase.from('schedule_rows').update({ [field]: value }).eq('id', rowId)
  }

  async function deleteRow(rowId) {
    await supabase.from('schedule_rows').delete().eq('id', rowId)
    setRows(prev => prev.filter(r => r.id !== rowId))
  }

  async function moveRow(index, dir) {
    const newRows = [...rows]
    const target = index + dir
    if (target < 0 || target >= newRows.length) return
    ;[newRows[index], newRows[target]] = [newRows[target], newRows[index]]
    setRows(newRows)
    await Promise.all(newRows.map((r, i) =>
      supabase.from('schedule_rows').update({ sort_order: i }).eq('id', r.id)
    ))
  }

  function canView() {
    if (!schedule || !profile) return false
    if (profile.is_manager) return true
    if (schedule.status === 'final') return true
    if (schedule.visible_to === 'all') return true
    if (schedule.visible_to === 'specific') return (schedule.visible_to_users || []).includes(profile.uid)
    return false
  }

  async function exportExcel() {
    if (!schedule || !selEv) return
    setExporting(true)
    const wb = XLSX.utils.book_new()
    wb.Workbook = { Views: [{ RTL: true }] }
    const ws = {}
    const borderThin = { top:{style:'thin',color:{rgb:'999999'}}, bottom:{style:'thin',color:{rgb:'999999'}}, left:{style:'thin',color:{rgb:'999999'}}, right:{style:'thin',color:{rgb:'999999'}} }
    ws['A1'] = { v: `לוז: ${selEv.title}`, t:'s', s:{ font:{bold:true,sz:16,name:'Calibri',color:{rgb:'CC1010'}}, alignment:{horizontal:'right',readingOrder:2} } }
    ws['A2'] = { v: `תאריך: ${fmtDate(selEv.date)}${selEv.venue?` | ${selEv.venue}`:''}`, t:'s', s:{ font:{sz:12,name:'Calibri',color:{rgb:'666666'}}, alignment:{horizontal:'right',readingOrder:2} } }
    ws['A3'] = { v: `משתתפים: ${schedule.participants||''}`, t:'s', s:{ font:{sz:12,name:'Calibri',italic:true}, alignment:{horizontal:'right',readingOrder:2} } }
    ws['A4'] = { v:'', t:'s' }
    const headers = ['שעה','מה','מי','הערות']
    headers.forEach((h,ci) => {
      const ref = XLSX.utils.encode_cell({r:4,c:ci})
      ws[ref] = { v:h, t:'s', s:{ fill:{patternType:'solid',fgColor:{rgb:'CC1010'}}, font:{bold:true,color:{rgb:'FFFFFF'},sz:12,name:'Calibri'}, alignment:{horizontal:'right',vertical:'center',readingOrder:2}, border:borderThin } }
    })
    rows.forEach((row,ri) => {
      const isOdd = ri%2!==0
      const vals = [row.time||'',row.what||'',row.who||'',row.notes||'']
      vals.forEach((v,ci) => {
        const ref = XLSX.utils.encode_cell({r:ri+5,c:ci})
        ws[ref] = { v, t:'s', s:{ fill:{patternType:'solid',fgColor:{rgb:isOdd?'FFF0F0':'FFFFFF'}}, font:{sz:12,name:'Calibri'}, alignment:{horizontal:'right',vertical:'center',readingOrder:2,wrapText:true}, border:borderThin } }
      })
    })
    ws['!ref'] = XLSX.utils.encode_range({s:{r:0,c:0},e:{r:rows.length+5,c:3}})
    ws['!views'] = [{rightToLeft:true}]
    ws['!cols'] = [{wch:10},{wch:35},{wch:25},{wch:30}]
    ws['!rows'] = [{hpt:28},{hpt:18},{hpt:18},{hpt:10},{hpt:22},...rows.map(r=>({hpt:Math.max(20,Math.ceil(Math.max((r.what||'').length/35,(r.who||'').length/25,(r.notes||'').length/30))*18)}))]
    ws['!merges'] = [{s:{r:0,c:0},e:{r:0,c:3}},{s:{r:1,c:0},e:{r:1,c:3}},{s:{r:2,c:0},e:{r:2,c:3}}]
    XLSX.utils.book_append_sheet(wb, ws, 'לוז')
    XLSX.writeFile(wb, `לוז_${selEv.title}_${selEv.date}.xlsx`)
    setExporting(false)
  }

  const selEv = events.find(e => e.id === selectedEvent)
  const isManager = profile?.is_manager

  return (
    <>
      <style>{`@media print { body * { visibility: hidden; } #schedule-print, #schedule-print * { visibility: visible; } #schedule-print { position: fixed; top: 0; left: 0; width: 100%; direction: rtl; } .no-print { display: none !important; } }`}</style>
      <div className="max-w-4xl">
        <div className="bg-white border border-gray-100 rounded-xl p-4 mb-4 no-print">
          <div className="text-[11px] font-semibold text-gray-500 mb-2">בחר אירוע</div>
          <select value={selectedEvent} onChange={e => selectEvent(e.target.value)}
            className="w-full text-sm px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 outline-none focus:border-[#E0197D]">
            <option value="">בחר אירוע...</option>
            {events.map(e => <option key={e.id} value={e.id}>{e.title} — {fmtDate(e.date)}</option>)}
          </select>
        </div>

        {importing && (
          <div className="bg-green-50 border border-green-200 rounded-xl px-4 py-3 mb-4 text-[13px] text-green-700 flex items-center gap-2 flex-row-reverse no-print">
            <i className="ti ti-loader-2 animate-spin" style={{fontSize:15}}/>
            מייבא שורות מ-Excel...
          </div>
        )}
        {generalFileViewer && (
          <div className="fixed inset-0 z-50 bg-black/70 flex flex-col no-print">
            <div className="flex items-center justify-between px-4 py-3 bg-white border-b border-gray-100 flex-row-reverse">
              <button onClick={() => setGeneralFileViewer(null)} className="flex items-center gap-1.5 text-gray-600 text-[13px]">
                <i className="ti ti-x" style={{fontSize:16}}/> סגור
              </button>
              <span className="text-[13px] font-medium text-gray-800 truncate max-w-[45%]">{generalFileViewer.name}</span>
              <a href={generalFileViewer.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[13px] text-[#E0197D] hover:underline">
                <i className="ti ti-external-link" style={{fontSize:14}}/> פתח בדפדפן
              </a>
            </div>
            <iframe src={generalFileViewer.url} className="flex-1 w-full hidden md:block" title={generalFileViewer.name} allow="fullscreen" style={{border:'none'}}/>
            <div className="flex-1 flex flex-col items-center justify-center gap-5 bg-gray-50 md:hidden px-6 text-center">
              <a href={generalFileViewer.url} target="_blank" rel="noopener noreferrer"
                className="flex items-center gap-2 text-[14px] bg-[#E0197D] text-white px-6 py-3 rounded-xl font-medium">
                <i className="ti ti-external-link" style={{fontSize:15}}/> פתח קובץ
              </a>
            </div>
          </div>
        )}

        {loading && <div className="text-center text-gray-400 py-8">טוען...</div>}
        {selectedEvent && !loading && !schedule && isManager && (
          <div className="bg-white border border-gray-100 rounded-xl p-8 text-center no-print">
            <div className="text-[14px] text-gray-500 mb-4">אין לוז לאירוע זה עדיין</div>
            <button onClick={createSchedule} className="bg-[#E0197D] text-white px-6 py-2.5 rounded-lg text-sm hover:bg-[#A0106A]">+ צור לוז חדש</button>
          </div>
        )}
        {selectedEvent && !loading && !schedule && !isManager && (
          <div className="bg-white border border-gray-100 rounded-xl p-8 text-center text-gray-400">אין לוז זמין לאירוע זה</div>
        )}

        {schedule && (canView() || isManager) && (
          <>
            {isManager && (
              <div className="bg-white border border-gray-100 rounded-xl p-3 mb-4 flex flex-col gap-2 no-print">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-gray-500">סטטוס:</span>
                  <button onClick={() => updateSchedule('status', schedule.status==='draft'?'final':'draft')}
                    className={`text-[12px] px-3 py-1.5 rounded-full border font-medium transition-colors ${schedule.status==='final'?'bg-[#E1F5EE] text-[#085041] border-[#085041]':'bg-[#FAEEDA] text-[#633806] border-[#633806]'}`}>
                    {schedule.status==='final' ? 'סופי' : 'בעבודה'}
                  </button>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] text-gray-500 whitespace-nowrap">גלוי ל:</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button onClick={() => updateSchedule('visible_to', 'managers')}
                      className={`text-[11px] px-2.5 py-1 rounded-full border transition-colors ${schedule.visible_to==='managers'?'bg-[#E0197D] text-white border-[#E0197D]':'border-gray-200 text-gray-500 hover:border-[#E0197D]'}`}>
                      מנהלים בלבד
                    </button>
                    <button onClick={() => updateSchedule('visible_to', 'all')}
                      className={`text-[11px] px-2.5 py-1 rounded-full border transition-colors ${schedule.visible_to==='all'?'bg-[#E0197D] text-white border-[#E0197D]':'border-gray-200 text-gray-500 hover:border-[#E0197D]'}`}>
                      כולם
                    </button>
                    <button onClick={() => updateSchedule('visible_to', 'specific')}
                      className={`text-[11px] px-2.5 py-1 rounded-full border transition-colors ${schedule.visible_to==='specific'?'bg-[#E0197D] text-white border-[#E0197D]':'border-gray-200 text-gray-500 hover:border-[#E0197D]'}`}>
                      אנשים ספציפיים
                    </button>
                  </div>
                </div>
                {schedule.visible_to === 'specific' && (
                  <div className="w-full mt-1">
                    <div className="text-[11px] text-gray-400 mb-1.5">בחר אנשי צוות:</div>
                    <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                      {crew.map(c => {
                        const selected = (schedule.visible_to_users||[]).includes(c.id)
                        return (
                          <button key={c.id}
                            onClick={async () => {
                              const current = schedule.visible_to_users || []
                              const updated = selected ? current.filter(id => id !== c.id) : [...current, c.id]
                              await supabase.from('schedules').update({ visible_to_users: updated }).eq('id', schedule.id)
                              setSchedule(prev => ({ ...prev, visible_to_users: updated }))
                            }}
                            className={`text-[11px] px-2.5 py-1 rounded-full border transition-colors ${selected?'bg-[#E1F5EE] text-[#085041] border-[#085041]':'border-gray-200 text-gray-500 hover:border-[#E0197D]'}`}>
                            {c.full_name}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
                <div className="flex-1"/>
                <button onClick={exportExcel} disabled={exporting}
                  className="flex items-center gap-1.5 text-[12px] px-3 py-1.5 border border-gray-200 rounded-lg hover:border-[#E0197D] text-gray-600 disabled:opacity-50">
                  <i className="ti ti-file-spreadsheet" style={{fontSize:14}}/> אקסל
                </button>
                <button onClick={() => window.print()}
                  className="flex items-center gap-1.5 text-[12px] px-3 py-1.5 border border-gray-200 rounded-lg hover:border-[#E0197D] text-gray-600">
                  <i className="ti ti-file-type-pdf" style={{fontSize:14}}/> PDF
                </button>
              </div>
            )}
            {!isManager && schedule.status==='final' && (
              <div className="flex gap-2 mb-4 justify-end no-print">
                <button onClick={exportExcel} disabled={exporting} className="flex items-center gap-1.5 text-[12px] px-3 py-1.5 border border-gray-200 rounded-lg hover:border-[#E0197D] text-gray-600 bg-white">
                  <i className="ti ti-file-spreadsheet" style={{fontSize:14}}/> ייצוא לאקסל
                </button>
                <button onClick={() => window.print()} className="flex items-center gap-1.5 text-[12px] px-3 py-1.5 border border-gray-200 rounded-lg hover:border-[#E0197D] text-gray-600 bg-white">
                  <i className="ti ti-file-type-pdf" style={{fontSize:14}}/> ייצוא PDF
                </button>
              </div>
            )}
            <div id="schedule-print" className="bg-white border border-gray-100 rounded-xl overflow-hidden">
              <div className="hidden print:flex justify-center py-3 border-b border-gray-200" style={{backgroundColor:'white'}}>
                <img src="/icon-192.png" style={{height:'55px'}} alt="הזירה"/>
              </div>
              <div className="px-6 py-5 border-b border-gray-100" style={{borderRight:'4px solid #E0197D'}}>
                <div className="flex items-start justify-between flex-row-reverse">
                  <div className="text-right">
                    <div className="text-[20px] font-bold text-gray-900">{selEv?.title}</div>
                    <div className="text-[13px] text-gray-500 mt-0.5">{fmtDate(selEv?.date)}{selEv?.venue?` · ${selEv.venue}`:''}</div>
                  </div>
                  <div className={`text-[11px] px-2.5 py-1 rounded-full font-medium no-print ${schedule.status==='final'?'bg-[#E1F5EE] text-[#085041]':'bg-[#FAEEDA] text-[#633806]'}`}>
                    {schedule.status==='final' ? 'סופי' : 'בעבודה'}
                  </div>
                </div>
                <div className="mt-3">
                  {isManager ? (
                    <div className="flex items-center gap-2 flex-row-reverse">
                      <span className="text-[11px] text-gray-400 whitespace-nowrap">משתתפים:</span>
                      <input value={schedule.participants||''} onChange={e => setSchedule(prev => ({...prev, participants: e.target.value}))}
                        onBlur={e => updateSchedule('participants', e.target.value)} placeholder="רשימת משתתפים..."
                        className="flex-1 text-[13px] px-3 py-1.5 border border-gray-200 rounded-lg bg-gray-50 outline-none focus:border-[#E0197D] text-right no-print"/>
                      <span className="hidden print:inline text-[13px] text-gray-700">{schedule.participants}</span>
                    </div>
                  ) : schedule.participants && (
                    <div className="text-[13px] text-gray-600 text-right">
                      <span className="text-[11px] text-gray-400 ml-1">משתתפים:</span>{schedule.participants}
                    </div>
                  )}
                </div>
              </div>
              <div className={`grid gap-0 bg-[#E0197D] text-white text-[12px] font-semibold no-print ${isManager?'grid-cols-[150px_2fr_1.5fr_1fr_40px]':'grid-cols-[150px_2fr_1.5fr_1fr]'}`}>
                <div className="px-3 py-2.5 text-right">שעה</div>
                <div className="px-3 py-2.5 text-right border-r border-red-700">מה</div>
                <div className="px-3 py-2.5 text-right border-r border-red-700">מי</div>
                <div className="px-3 py-2.5 text-right border-r border-red-700">הערות</div>
                {isManager && <div className="px-2 py-2.5"/>}
              </div>
              {rows.length === 0 && (
                <div className="text-center text-[13px] text-gray-400 py-8 no-print">
                  {isManager ? 'לחץ על "הוסף שורה" כדי להתחיל' : 'הלוז ריק'}
                </div>
              )}
              {rows.map((row, index) => (
                <div key={row.id}
                  className={`grid gap-0 border-b border-gray-50 group ${isManager?'grid-cols-[150px_2fr_1.5fr_1fr_40px]':'grid-cols-[150px_2fr_1.5fr_1fr]'} ${index%2===0?'bg-white':'bg-[#FFF8F8]'}`}>
                  {isManager ? (
                    <>
                      <textarea value={row.time||''} onChange={e=>updateRow(row.id,'time',e.target.value)} wrap="off"
                        className="px-3 py-2 text-[13px] bg-transparent outline-none text-right border-l border-gray-100 font-mono resize-none w-full leading-5 whitespace-nowrap" rows={1}/>
                      <textarea value={row.what||''} onChange={e=>updateRow(row.id,'what',e.target.value)}
                        className="px-3 py-2 text-[13px] bg-transparent outline-none text-right border-l border-gray-100 resize-none w-full leading-5" rows={Math.max(1,Math.ceil((row.what||'').length/30))}/>
                      <textarea value={row.who||''} onChange={e=>updateRow(row.id,'who',e.target.value)}
                        className="px-3 py-2 text-[13px] bg-transparent outline-none text-right border-l border-gray-100 resize-none w-full leading-5" rows={Math.max(1,Math.ceil((row.who||'').length/20))}/>
                      <textarea value={row.notes||''} onChange={e=>updateRow(row.id,'notes',e.target.value)}
                        className="px-3 py-2 text-[13px] bg-transparent outline-none text-right border-l border-gray-100 text-gray-500 resize-none w-full leading-5" rows={Math.max(1,Math.ceil((row.notes||'').length/20))}/>
                      <div className="flex flex-col items-center justify-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button onClick={() => moveRow(index,-1)} disabled={index===0} className="text-gray-300 hover:text-gray-600 disabled:opacity-20 p-0.5">
                          <i className="ti ti-chevron-up" style={{fontSize:11}}/>
                        </button>
                        <button onClick={() => deleteRow(row.id)} className="text-gray-300 hover:text-red-500 p-0.5">
                          <i className="ti ti-trash" style={{fontSize:11}}/>
                        </button>
                        <button onClick={() => moveRow(index,1)} disabled={index===rows.length-1} className="text-gray-300 hover:text-gray-600 disabled:opacity-20 p-0.5">
                          <i className="ti ti-chevron-down" style={{fontSize:11}}/>
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="px-3 py-2.5 text-[13px] text-right border-l border-gray-100 font-mono text-[#E0197D] font-medium whitespace-nowrap">{row.time && row.time !== "00:00" ? row.time : ""}</div>
                      <div className="px-3 py-2.5 text-[13px] text-right border-l border-gray-100 break-words">{row.what || ""}</div>
                      <div className="px-3 py-2.5 text-[13px] text-right border-l border-gray-100 text-gray-600 break-words">{row.who || ""}</div>
                      <div className="px-3 py-2.5 text-[13px] text-right text-gray-400 break-words">{row.notes || ""}</div>
                    </>
                  )}
                </div>
              ))}
              {isManager && (
                <div className="flex no-print">
                  <button onClick={addRow}
                    className="flex-1 py-3 text-[13px] text-gray-400 hover:text-[#E0197D] hover:bg-[#FCE4F3] transition-colors flex items-center justify-center gap-1">
                    <i className="ti ti-plus" style={{fontSize:13}}/> הוסף שורה
                  </button>
                </div>
              )}
            </div>
          </>
        )}
        {schedule && !canView() && !isManager && (
          <div className="bg-white border border-gray-100 rounded-xl p-8 text-center text-gray-400">הלוז עדיין לא זמין לצפייה</div>
        )}
      </div>
    </>
  )
}

// HAZIRA-GENSCHED-DUPFIX-V33
function fmtDayHeader(ds) {
  if (!ds) return ''
  const parts = String(ds).split('-').map(Number)
  const y = parts[0], m = parts[1], d = parts[2]
  if (!y || !m || !d) return ''
  const dt = new Date(y, m - 1, d)
  const days = ['א׳','ב׳','ג׳','ד׳','ה׳','ו׳','ש׳']
  const months = ['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר']
  return 'יום ' + days[dt.getDay()] + ' · ' + d + ' ' + months[m - 1]
}

export function GeneralSchedulesMode() {
  const [schedules, setSchedules] = useState([])
  const [loading, setLoading] = useState(true)
  const [openId, setOpenId] = useState(null)
  const [rows, setRows] = useState({})
  const [showNew, setShowNew] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newVenue, setNewVenue] = useState('')
  const [saving, setSaving] = useState(false)
  const [importingId, setImportingId] = useState(null)
  const [dragIdx, setDragIdx] = useState(null)
  const [dragSch, setDragSch] = useState(null)
  const [dropIdx, setDropIdx] = useState(null)
  const [schedSearch, setSchedSearch] = useState('')

  useEffect(() => { load() }, [])

  useEffect(() => {
    try {
      const sid = new URLSearchParams(window.location.search).get('schedule')
      if (sid) {
        setOpenId(sid)
        loadRows(sid)
        setTimeout(() => { const el = document.getElementById('gs-' + sid); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, 700)
      }
    } catch (e) {}
  }, [])

  async function backToProduction(prodEventId) {
    if (!prodEventId) { window.location.href = '/dashboard/production'; return }
    const { data } = await supabase.from('production_events').select('event_name,date').eq('id', prodEventId).maybeSingle()
    const name = data && data.event_name ? data.event_name : ''
    const date = data && data.date ? data.date : ''
    window.location.href = '/dashboard/production?inq=' + encodeURIComponent(name) + (date ? '&date=' + encodeURIComponent(date) : '')
  }

  async function load() {
    setLoading(true)
    const { data } = await supabase.from('general_schedules').select('*').order('title', { ascending: true })
    setSchedules(data || [])
    setLoading(false)
  }

  async function loadRows(scheduleId) {
    const { data } = await supabase.from('general_schedule_rows').select('*').eq('schedule_id', scheduleId).order('sort_order')
    setRows(prev => ({ ...prev, [scheduleId]: data || [] }))
  }

  async function createSchedule() {
    if (!newTitle.trim()) return
    setSaving(true)
    const { data } = await supabase.from('general_schedules').insert({ title: newTitle.trim(), venue: newVenue || null, participants: '' }).select().single()
    if (data) {
      setSchedules(prev => [data, ...prev])
      setRows(prev => ({ ...prev, [data.id]: [] }))
      setOpenId(data.id)
      setNewTitle('')
      setNewVenue('')
      setShowNew(false)
    }
    setSaving(false)
  }

  async function updateSchedule(id, field, value) {
    await supabase.from('general_schedules').update({ [field]: value }).eq('id', id)
    setSchedules(prev => prev.map(s => s.id === id ? { ...s, [field]: value } : s))
  }

  async function deleteSchedule(id) {
    await supabase.from('general_schedules').delete().eq('id', id)
    setSchedules(prev => prev.filter(s => s.id !== id))
    if (openId === id) setOpenId(null)
  }

  async function duplicateSchedule(sch) {
    const { data: newSch } = await supabase.from('general_schedules').insert({ title: sch.title + ' (עותק)', venue: sch.venue, participants: sch.participants || '' }).select().single()
    if (!newSch) return
    const { data: srcRows2 } = await supabase.from('general_schedule_rows').select('*').eq('schedule_id', sch.id).order('sort_order')
    const srcRows = srcRows2 || []
    let insertedRows = []
    if (srcRows.length > 0) {
      const { data: ins } = await supabase.from('general_schedule_rows')
        .insert(srcRows.map((r,i) => ({ schedule_id: newSch.id, time: r.time, what: r.what, who: r.who, notes: r.notes, row_type: r.row_type || 'item', day_date: r.day_date || null, day_label: r.day_label || null, sort_order: i })))
        .select()
      insertedRows = (ins || []).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    }
    setSchedules(prev => [newSch, ...prev])
    setRows(prev => ({ ...prev, [newSch.id]: insertedRows }))
  }

  async function addRow(scheduleId) {
    const currentRows = rows[scheduleId] || []
    const { data } = await supabase.from('general_schedule_rows').insert({
      schedule_id: scheduleId, time: '', what: '', who: '', notes: '', sort_order: currentRows.length
    }).select().single()
    if (data) setRows(prev => ({ ...prev, [scheduleId]: [...(prev[scheduleId] || []), data] }))
  }

  async function addDay(scheduleId) {
    const currentRows = rows[scheduleId] || []
    const t = new Date()
    const ds = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0')
    const { data } = await supabase.from('general_schedule_rows').insert({
      schedule_id: scheduleId, row_type: 'day', day_date: ds, day_label: '', time: '', what: '', who: '', notes: '', sort_order: currentRows.length
    }).select().single()
    if (data) setRows(prev => ({ ...prev, [scheduleId]: [...(prev[scheduleId] || []), data] }))
  }

  async function updateRow(scheduleId, rowId, field, value) {
    setRows(prev => ({ ...prev, [scheduleId]: prev[scheduleId].map(r => r.id === rowId ? { ...r, [field]: value } : r) }))
    await supabase.from('general_schedule_rows').update({ [field]: value }).eq('id', rowId)
  }

  async function deleteRow(scheduleId, rowId) {
    await supabase.from('general_schedule_rows').delete().eq('id', rowId)
    setRows(prev => ({ ...prev, [scheduleId]: prev[scheduleId].filter(r => r.id !== rowId) }))
  }

  async function moveRow(scheduleId, index, dir) {
    const curr = [...(rows[scheduleId] || [])]
    const target = index + dir
    if (target < 0 || target >= curr.length) return
    ;[curr[index], curr[target]] = [curr[target], curr[index]]
    setRows(prev => ({ ...prev, [scheduleId]: curr }))
    await Promise.all(curr.map((r, i) => supabase.from('general_schedule_rows').update({ sort_order: i }).eq('id', r.id)))
  }

  async function addRowAt(scheduleId, index) {
    const curr = [...(rows[scheduleId] || [])]
    const { data } = await supabase.from('general_schedule_rows').insert({
      schedule_id: scheduleId, time:'', what:'', who:'', notes:'', sort_order: index
    }).select().single()
    if (!data) return
    curr.splice(index, 0, data)
    setRows(prev => ({ ...prev, [scheduleId]: curr }))
    await Promise.all(curr.map((r,i) => supabase.from('general_schedule_rows').update({ sort_order: i }).eq('id', r.id)))
  }
  async function reorderRows(scheduleId, from, to) {
    if (from == null || to == null || from === to) return
    const curr = [...(rows[scheduleId] || [])]
    const [moved] = curr.splice(from, 1)
    const insertAt = to > from ? to - 1 : to
    curr.splice(insertAt, 0, moved)
    setRows(prev => ({ ...prev, [scheduleId]: curr }))
    await Promise.all(curr.map((r,i) => supabase.from('general_schedule_rows').update({ sort_order: i }).eq('id', r.id)))
  }
  async function importExcel(scheduleId, file) {
    setImportingId(scheduleId)
    const XLSX = await import('xlsx-js-style')
    const buf = await file.arrayBuffer()
    const wb = XLSX.read(buf, { type: 'array' })
    const ws = wb.Sheets[wb.SheetNames[0]]
    const json = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
    const techRow = json[2] || []
    const castRow = json[3] || []
    const techNames = techRow.map(c => String(c||"").trim()).filter(c => c.length > 1)
    const castNames = castRow.map(c => String(c||"").trim()).filter(c => c.length > 1)
    const allParticipants = [...new Set([...techNames,...castNames])].join(", ")
    const SKIP = ['שעה','מה','מי','הערות','time']
    const excelRows = json
      .filter(r => r.some(c => String(c).trim()))
      .filter(r => !SKIP.includes(String(r[0] || '').trim()))
      .map(r => ({
        time: (() => { const v = r[0]; if (typeof v === 'number') { const t = Math.round(v*24*60); return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0') } return String(v || '').trim() })(),
        what: String(r[1] || '').trim(),
        who:  String(r[2] || '').trim(),
        notes: String(r[3] || '').trim(),
      }))
    const currentRows = rows[scheduleId] || []
    const inserted = []
    for (let i = 0; i < excelRows.length; i++) {
      const { data } = await supabase.from('general_schedule_rows').insert({
        schedule_id: scheduleId, ...excelRows[i], sort_order: currentRows.length + i
      }).select().single()
      if (data) inserted.push(data)
    }
    setRows(prev => ({ ...prev, [scheduleId]: [...(prev[scheduleId] || []), ...inserted] }))
    if (allParticipants) {
      supabase.from("general_schedules").update({ participants: allParticipants }).eq("id", scheduleId)
      setSchedules(prev => prev.map(s => s.id === scheduleId ? { ...s, participants: allParticipants } : s))
    }
    setImportingId(null)
  }

  function toggleOpen(id) {
    if (openId === id) { setOpenId(null); return }
    setOpenId(id)
    if (!rows[id]) loadRows(id)
  }

  async function exportXlsx(sch) {
    let schRows = rows[sch.id]
    if (!schRows) {
      const { data } = await supabase
        .from('general_schedule_rows')
        .select('*')
        .eq('schedule_id', sch.id)
        .order('sort_order')
      schRows = data || []
    }
    const wb = XLSX.utils.book_new()
    wb.Workbook = { Views: [{ RTL: true }] }
    const ws = {}
    const border = {
      top:    { style: 'thin', color: { rgb: '999999' } },
      bottom: { style: 'thin', color: { rgb: '999999' } },
      left:   { style: 'thin', color: { rgb: '999999' } },
      right:  { style: 'thin', color: { rgb: '999999' } },
    }
    ws['A1'] = { v: `לוז: ${sch.title}`, t: 's', s: { font: { bold: true, sz: 16, name: 'Calibri', color: { rgb: 'CC1010' } }, alignment: { horizontal: 'right', readingOrder: 2 } } }
    ws['A2'] = { v: sch.venue || '', t: 's', s: { font: { sz: 12, name: 'Calibri', color: { rgb: '666666' } }, alignment: { horizontal: 'right', readingOrder: 2 } } }
    ws['A3'] = { v: `משתתפים: ${sch.participants || ''}`, t: 's', s: { font: { sz: 12, name: 'Calibri', italic: true }, alignment: { horizontal: 'right', readingOrder: 2 } } }
    ws['A4'] = { v: '', t: 's' }
    const headers = ['שעה', 'מה', 'מי', 'הערות']
    headers.forEach((h, ci) => {
      const ref = XLSX.utils.encode_cell({ r: 4, c: ci })
      ws[ref] = { v: h, t: 's', s: { fill: { patternType: 'solid', fgColor: { rgb: 'CC1010' } }, font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 12, name: 'Calibri' }, alignment: { horizontal: 'right', vertical: 'center', readingOrder: 2 }, border } }
    })
    schRows.forEach((row, ri) => {
      const isDay = row.row_type === 'day'
      const isOdd = ri % 2 !== 0
      const vals = isDay
        ? ['', fmtDayHeader(row.day_date) + (row.day_label ? ' · ' + row.day_label : ''), '', '']
        : [row.time || '', row.what || '', row.who || '', row.notes || '']
      vals.forEach((v, ci) => {
        const ref = XLSX.utils.encode_cell({ r: ri + 5, c: ci })
        ws[ref] = { v, t: 's', s: { fill: { patternType: 'solid', fgColor: { rgb: isDay ? 'F8D7E8' : (isOdd ? 'FFF0F0' : 'FFFFFF') } }, font: { sz: 12, name: 'Calibri', bold: isDay }, alignment: { horizontal: 'right', vertical: 'center', readingOrder: 2, wrapText: true }, border } }
      })
    })
    ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: schRows.length + 5, c: 3 } })
    ws['!views'] = [{ rightToLeft: true }]
    ws['!cols'] = [{ wch: 10 }, { wch: 35 }, { wch: 25 }, { wch: 30 }]
    ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }, { s: { r: 1, c: 0 }, e: { r: 1, c: 3 } }, { s: { r: 2, c: 0 }, e: { r: 2, c: 3 } }]
    XLSX.utils.book_append_sheet(wb, ws, 'לוז')
    XLSX.writeFile(wb, `לוז_${sch.title}.xlsx`)
  }

  async function exportPdf(sch) {
    let schRows = rows[sch.id]
    if (!schRows) {
      const { data } = await supabase
        .from('general_schedule_rows')
        .select('*')
        .eq('schedule_id', sch.id)
        .order('sort_order')
      schRows = data || []
    }
    const win = window.open('', '_blank')
    win.document.write(`
      <html dir="rtl">
      <head>
        <meta charset="utf-8"/>
        <title>לוז: ${sch.title}</title>
        <style>
          body { font-family: Arial, sans-serif; direction: rtl; padding: 24px; color: #111; }
          h2 { color: #CC1010; margin-bottom: 4px; }
          .meta { color: #666; font-size: 13px; margin-bottom: 16px; }
          table { width: 100%; border-collapse: collapse; font-size: 13px; }
          th { background: #E0197D; color: white; padding: 8px 12px; text-align: right; }
          td { padding: 7px 12px; border-bottom: 1px solid #eee; text-align: right; }
          tr:nth-child(even) { background: #FFF8F8; }
        </style>
      </head>
      <body>
        <h2>${sch.title}</h2>
        <div class="meta">
          ${sch.venue ? `<span>${sch.venue}</span> · ` : ''}
          ${sch.participants ? `משתתפים: ${sch.participants}` : ''}
        </div>
        <table>
          <thead><tr><th>שעה</th><th>מה</th><th>מי</th><th>הערות</th></tr></thead>
          <tbody>
            ${schRows.map(r => r.row_type === 'day' ? `
              <tr>
                <td colspan="4" style="background:#FCE4F3;font-weight:bold;color:#A0106A">${fmtDayHeader(r.day_date)}${r.day_label ? ' · ' + r.day_label : ''}</td>
              </tr>` : `
              <tr>
                <td style="font-family:monospace;white-space:nowrap">${r.time || ''}</td>
                <td>${r.what || ''}</td>
                <td>${r.who || ''}</td>
                <td style="color:#888">${r.notes || ''}</td>
              </tr>`).join('')}
          </tbody>
        </table>
        <script>window.onload = () => { window.print(); window.onafterprint = () => window.close(); }<\/script>
      </body>
      </html>
    `)
    win.document.close()
  }

  async function rundownRows(sch) {
    let schRows = rows[sch.id]
    if (!schRows) {
      const { data } = await supabase
        .from('general_schedule_rows')
        .select('*')
        .eq('schedule_id', sch.id)
        .order('sort_order')
      schRows = data || []
    }
    return schRows
  }

  function rundownText(sch, schRows) {
    let txt = 'לוז: ' + sch.title + '\n'
    if (sch.venue) txt += sch.venue + '\n'
    if (sch.participants) txt += 'משתתפים: ' + sch.participants + '\n'
    txt += '\n'
    schRows.forEach(r => {
      if (r.row_type === 'day') {
        txt += '\n*' + fmtDayHeader(r.day_date) + (r.day_label ? ' · ' + r.day_label : '') + '*\n'
      } else {
        const parts = []
        if (r.time) parts.push(r.time)
        if (r.what) parts.push(r.what)
        if (r.who) parts.push('(' + r.who + ')')
        let line = parts.join(' · ')
        if (r.notes) line += ' — ' + r.notes
        txt += line + '\n'
      }
    })
    return txt.trim()
  }

  async function buildRundownPdfUrl(sch) {
    const schRows = await rundownRows(sch)
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;left:-10000px;top:0;width:760px;background:#fff;font-family:Arial,sans-serif;direction:rtl'
    document.body.appendChild(host)
    const gcols = 'grid-template-columns:90px 1.4fr 120px 1.4fr'
    const mk = (html) => { const d = document.createElement('div'); d.style.width = '760px'; d.style.background = '#fff'; d.innerHTML = html; host.appendChild(d); return d.firstElementChild }
    const headerEl = mk(`<div style="padding:24px 24px 8px">
      <h2 style="color:#CC1010;margin:0 0 4px;font-size:20px">${sch.title}</h2>
      <div style="color:#666;font-size:13px">${sch.venue?sch.venue+' · ':''}${sch.participants?'משתתפים: '+sch.participants:''}</div></div>`)
    const th = 'padding:8px 12px;text-align:right;font-size:13px;font-weight:bold;color:#fff;background:#E0197D'
    const colEl = mk(`<div style="display:grid;${gcols};padding:0 24px"><div style="${th}">שעה</div><div style="${th}">מה</div><div style="${th}">מי</div><div style="${th}">הערות</div></div>`)
    const cellB = 'padding:7px 12px;border-bottom:1px solid #eee;text-align:right;font-size:13px'
    const rowEls = schRows.map(r => r.row_type === 'day'
      ? mk(`<div style="padding:0 24px"><div style="background:#FCE4F3;font-weight:bold;color:#A0106A;${cellB}">${fmtDayHeader(r.day_date)}${r.day_label ? ' · ' + r.day_label : ''}</div></div>`)
      : mk(`<div style="display:grid;${gcols};padding:0 24px"><div style="font-family:monospace;white-space:nowrap;${cellB}">${r.time||''}</div><div style="${cellB}">${r.what||''}</div><div style="${cellB}">${r.who||''}</div><div style="color:#888;${cellB}">${r.notes||''}</div></div>`)
    )
    try {
      const html2canvas = (await import('html2canvas')).default
      const { jsPDF } = await import('jspdf')
      const scale = 2
      const toImg = async (el) => { const c = await html2canvas(el, { scale, backgroundColor: '#ffffff' }); return { data: c.toDataURL('image/png'), h: c.height / scale } }
      const pdf = new jsPDF('p', 'pt', 'a4')
      const pageW = pdf.internal.pageSize.getWidth()
      const pageH = pdf.internal.pageSize.getHeight()
      const marginTop = 20, marginBottom = 24
      const k = pageW / 760
      let y = marginTop
      const place = (img) => { const h = img.h * k; pdf.addImage(img.data, 'PNG', 0, y, pageW, h); y += h }
      const headerImg = await toImg(headerEl)
      const colImg = await toImg(colEl)
      const rowImgs = []
      for (const el of rowEls) rowImgs.push(await toImg(el))
      place(headerImg)
      place(colImg)
      for (let i = 0; i < rowImgs.length; i++) {
        let needed = rowImgs[i].h * k
        if (schRows[i].row_type === 'day' && i + 1 < rowImgs.length) needed += rowImgs[i + 1].h * k
        if (y + needed > pageH - marginBottom) { pdf.addPage(); y = marginTop; place(colImg) }
        place(rowImgs[i])
      }
      const blob = pdf.output('blob')
      const path = `${sch.id}.pdf`
      const up = await supabase.storage.from('rundowns').upload(path, blob, { upsert: true, contentType: 'application/pdf' })
      if (up.error) { alert('שגיאה בהעלאת הקובץ: ' + up.error.message); return null }
      const { data: pub } = supabase.storage.from('rundowns').getPublicUrl(path)
      return pub.publicUrl + '?t=' + Date.now()
    } catch (e) {
      alert('שגיאה ביצירת ה-PDF: ' + (e && e.message ? e.message : e))
      return null
    } finally {
      document.body.removeChild(host)
    }
  }

  async function sharePdf(sch) {
    const url = await buildRundownPdfUrl(sch)
    if (!url) return
    window.open('https://wa.me/?text=' + encodeURIComponent('לוז: ' + sch.title + '\n' + url), '_blank')
  }

  async function sendEmail(sch) {
    const url = await buildRundownPdfUrl(sch)
    if (!url) return
    window.location.href = 'mailto:?subject=' + encodeURIComponent('לוז: ' + sch.title) + '&body=' + encodeURIComponent('לוז: ' + sch.title + '\n' + url)
  }

  if (loading) return <div className="text-center text-gray-400 py-8">טוען...</div>

  const _q = schedSearch.trim().toLowerCase()
  const shownSchedules = _q
    ? schedules.filter(s => (s.title || '').toLowerCase().includes(_q) || (s.venue || '').toLowerCase().includes(_q) || (s.participants || '').toLowerCase().includes(_q))
    : schedules

  return (
    <div className="max-w-5xl">
      <div className="flex justify-between items-center gap-2 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-[180px] max-w-xs">
          <i className="ti ti-search absolute top-1/2 -translate-y-1/2 right-2.5 text-gray-300" style={{fontSize:14}}/>
          <input value={schedSearch} onChange={e => setSchedSearch(e.target.value)}
            placeholder="חיפוש לוז..."
            className="w-full text-sm pr-8 pl-2 py-2 border border-gray-200 rounded-lg bg-gray-50 outline-none focus:border-[#E0197D] text-right"/>
        </div>
        <button onClick={() => setShowNew(v => !v)}
          className="bg-[#E0197D] text-white text-sm px-4 py-2 rounded-lg hover:bg-[#A0106A] flex items-center gap-1">
          <i className="ti ti-plus"/> לוז חדש
        </button>
      </div>
      {showNew && (
        <div className="bg-white border border-gray-100 rounded-xl p-4 mb-4">
          <input value={newTitle} onChange={e => setNewTitle(e.target.value)}
            placeholder="שם הלוז *"
            className="w-full text-sm px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 outline-none focus:border-[#E0197D] text-right mb-2"/>
          <select value={newVenue} onChange={e => setNewVenue(e.target.value)}
            className="w-full text-sm px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 outline-none focus:border-[#E0197D] text-right mb-3">
            <option value="">בחר אולם</option>
            {VENUES.map(v => <option key={v} value={v}>{v}</option>)}
          </select>
          <div className="flex gap-2">
            <button onClick={createSchedule} disabled={saving || !newTitle.trim()}
              className="flex-1 bg-[#E0197D] text-white text-sm py-2 rounded-lg hover:bg-[#A0106A] disabled:opacity-50">
              {saving ? 'שומר...' : 'צור לוז'}
            </button>
            <button onClick={() => setShowNew(false)} className="px-4 py-2 border border-gray-200 rounded-lg text-sm text-gray-500">ביטול</button>
          </div>
        </div>
      )}
      {schedules.length === 0 && !showNew && (
        <div className="bg-white border border-gray-100 rounded-xl p-8 text-center text-[13px] text-gray-400">
          אין לוזים — לחץ על "לוז חדש" להתחלה
        </div>
      )}
      {schedules.length > 0 && shownSchedules.length === 0 && (
        <div className="bg-white border border-gray-100 rounded-xl p-8 text-center text-[13px] text-gray-400">
          לא נמצאו לוזים תואמים
        </div>
      )}
      {shownSchedules.map(sch => {
        const isOpen = openId === sch.id
        const schRows = rows[sch.id] || []
        return (
          <div key={sch.id} id={`gs-${sch.id}`} className="bg-white border border-gray-100 rounded-xl mb-3 overflow-hidden">
            <div className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-gray-50 flex-row-reverse"
              onClick={() => toggleOpen(sch.id)}>
              <div className="flex-1 text-right">
                <input
                  value={sch.title}
                  onChange={e => setSchedules(prev => prev.map(s => s.id === sch.id ? {...s, title: e.target.value} : s))}
                  onBlur={e => updateSchedule(sch.id, 'title', e.target.value)}
                  onClick={e => e.stopPropagation()}
                  className="text-[13px] font-semibold text-gray-800 bg-transparent outline-none text-right w-full"
                />
                <div className="text-[11px] text-gray-400 mt-0.5 flex gap-2 justify-end flex-wrap">
                  {sch.venue && <span>{sch.venue}</span>}
                  {sch.participants && <span>{sch.participants}</span>}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <input type="file" accept=".xlsx,.xls" className="hidden" id={`xl-${sch.id}`}
                  onChange={e => { if (e.target.files[0]) importExcel(sch.id, e.target.files[0]); e.target.value = '' }}/>
                <button onClick={e => { e.stopPropagation(); exportXlsx(sch) }}
                  className="text-gray-300 hover:text-green-600 p-1" title="ייצוא אקסל">
                  <i className="ti ti-file-spreadsheet" style={{fontSize:13}}/>
                </button>
                <button onClick={e => { e.stopPropagation(); exportPdf(sch) }}
                  className="text-gray-300 hover:text-[#E0197D] p-1" title="ייצוא PDF">
                  <i className="ti ti-file-type-pdf" style={{fontSize:13}}/>
                </button>
                <button onClick={e => { e.stopPropagation(); sharePdf(sch) }}
                  className="text-gray-300 hover:text-green-600 p-1" title="שלח PDF בוואטסאפ">
                  <i className="ti ti-brand-whatsapp" style={{fontSize:13}}/>
                </button>
                <button onClick={e => { e.stopPropagation(); sendEmail(sch) }}
                  className="text-gray-300 hover:text-[#E0197D] p-1" title="שלח במייל">
                  <i className="ti ti-mail" style={{fontSize:13}}/>
                </button>
                <button onClick={e => { e.stopPropagation(); document.getElementById(`xl-${sch.id}`).click() }}
                  className="text-gray-300 hover:text-green-600 p-1" title="ייבא מאקסל">
                  <i className="ti ti-table-import" style={{fontSize:13}}/>
                </button>
                <button onClick={e => { e.stopPropagation(); if (!rows[sch.id]) loadRows(sch.id).then(()=>duplicateSchedule(sch)); else duplicateSchedule(sch) }}
                  className="text-gray-300 hover:text-[#E0197D] p-1" title="שכפל לוז">
                  <i className="ti ti-copy" style={{fontSize:13}}/>
                </button>
                <button onClick={e => { e.stopPropagation(); if (window.confirm('למחוק את הלוז?')) deleteSchedule(sch.id) }}
                  className="text-gray-300 hover:text-red-500 p-1">
                  <i className="ti ti-trash" style={{fontSize:13}}/>
                </button>
                <i className={`ti ${isOpen ? 'ti-chevron-up' : 'ti-chevron-down'} text-gray-300`} style={{fontSize:13}}/>
              </div>
            </div>
            {isOpen && (
              <div className="border-t border-gray-50">
                {sch.linked_event_id && (
                  <div className="px-4 pt-3 no-print">
                    <button onClick={() => backToProduction(sch.linked_event_id)}
                      className="text-[12px] px-3 py-1.5 rounded-lg border border-[#E0197D] text-[#E0197D] hover:bg-[#FCE4F3] flex items-center gap-1.5">
                      <i className="ti ti-arrow-back-up" style={{fontSize:14}}/> חזרה להפקה הטכנית
                    </button>
                  </div>
                )}
                <div className="px-4 py-3 border-b border-gray-50">
                  <div className="flex gap-2 mb-2">
                    <select defaultValue={sch.venue||''} onBlur={e => updateSchedule(sch.id, 'venue', e.target.value)}
                      onChange={e => updateSchedule(sch.id, 'venue', e.target.value)}
                      className="text-[13px] px-3 py-1.5 border border-gray-200 rounded-lg bg-gray-50 outline-none focus:border-[#E0197D] text-right w-40">
                      <option value="">בחר אולם</option>
                      {VENUES.map(v => <option key={v} value={v}>{v}</option>)}
                    </select>
                  </div>
                  <input value={sch.participants || ''}
                    onChange={e => setSchedules(prev => prev.map(s => s.id === sch.id ? {...s, participants: e.target.value} : s))}
                    onBlur={e => updateSchedule(sch.id, 'participants', e.target.value)}
                    placeholder="משתתפים..."
                    className="w-full text-[13px] px-3 py-1.5 border border-gray-200 rounded-lg bg-gray-50 outline-none focus:border-[#E0197D] text-right"/>
                </div>
                {importingId === sch.id && (
                  <div className="px-4 py-2 text-[12px] text-green-600 flex items-center gap-1 flex-row-reverse">
                    <i className="ti ti-loader-2 animate-spin"/> מייבא שורות...
                  </div>
                )}
                <div className="overflow-x-auto"><table className="w-full border-collapse" style={{tableLayout:"auto"}}>
                  <colgroup>
                    <col style={{width:'150px',minWidth:'150px'}}/>
                    <col/>
                    <col/>
                    <col/>
                    <col style={{width:'36px'}}/>
                  </colgroup>
                  <thead>
                    <tr className="bg-[#E0197D] text-white text-[11px] font-semibold">
                      <th className="px-3 py-2 text-right font-semibold whitespace-nowrap" style={{width:"150px"}}>שעה</th>
                      <th className="px-3 py-2 text-right font-semibold border-r border-red-700">מה</th>
                      <th className="px-3 py-2 text-right font-semibold border-r border-red-700">מי</th>
                      <th className="px-3 py-2 text-right font-semibold border-r border-red-700">הערות</th>
                      <th/>
                    </tr>
                  </thead>
                  <tbody>
                {schRows.length === 0 && (
                  <tr><td colSpan={5} className="text-center text-[12px] text-gray-400 py-6">אין שורות — הוסף שורה או ייבא מאקסל</td></tr>
                )}
                {schRows.map((row, idx) => (
                  row.row_type === 'day' ? (
                  <tr key={row.id}
                    onDragOver={e => { if (dragSch !== sch.id) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; const r = e.currentTarget.getBoundingClientRect(); const t = (e.clientY - r.top) > r.height / 2 ? idx + 1 : idx; if (dropIdx !== t) setDropIdx(t) }}
                    onDrop={e => { e.preventDefault(); reorderRows(sch.id, dragIdx, dropIdx); setDragIdx(null); setDragSch(null); setDropIdx(null) }}
                    className={`border-y border-[#E0197D] group bg-[#FCE4F3] ${dragSch===sch.id && dragIdx===idx ? 'opacity-40' : ''} ${dragSch===sch.id && dropIdx===idx && dragIdx!==idx ? '[&>td]:border-t-2 [&>td]:border-t-[#E0197D]' : ''}`}>
                    <td colSpan={4} className="px-3 py-2">
                      <div className="flex items-center gap-2 flex-row-reverse flex-wrap">
                        <input type="date" value={row.day_date||''} onChange={e=>updateRow(sch.id,row.id,'day_date',e.target.value)}
                          className="text-[12px] border border-[#E0197D]/40 rounded px-2 py-1 bg-white outline-none focus:border-[#E0197D]"/>
                        <span className="text-[13px] font-bold text-[#A0106A] whitespace-nowrap">{fmtDayHeader(row.day_date)}</span>
                        <input value={row.day_label||''} onChange={e=>updateRow(sch.id,row.id,'day_label',e.target.value)}
                          placeholder="תווית (אופציונלי)"
                          className="text-[12px] font-semibold text-[#A0106A] bg-transparent outline-none border-b border-transparent focus:border-[#E0197D] text-right flex-1 min-w-[120px]"/>
                      </div>
                    </td>
                    <td style={{width:"36px"}} className="align-middle">
                      <div className="flex flex-col items-center justify-center gap-0.5">
                        <span draggable onDragStart={e => { setDragSch(sch.id); setDragIdx(idx); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(row.id)) }}
                          onDragEnd={() => { setDragIdx(null); setDragSch(null); setDropIdx(null) }}
                          title="גרור לשינוי סדר" className="cursor-grab active:cursor-grabbing text-[#E0197D]/50 hover:text-[#E0197D] p-0.5">
                          <i className="ti ti-grip-vertical" style={{fontSize:14}}/>
                        </span>
                        <button onClick={() => deleteRow(sch.id, row.id)} className="text-gray-300 hover:text-red-500 p-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <i className="ti ti-trash" style={{fontSize:10}}/>
                        </button>
                      </div>
                    </td>
                  </tr>
                  ) : (
                  <tr key={row.id}
                    onDragOver={e => { if (dragSch !== sch.id) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; const r = e.currentTarget.getBoundingClientRect(); const t = (e.clientY - r.top) > r.height / 2 ? idx + 1 : idx; if (dropIdx !== t) setDropIdx(t) }}
                    onDrop={e => { e.preventDefault(); reorderRows(sch.id, dragIdx, dropIdx); setDragIdx(null); setDragSch(null); setDropIdx(null) }}
                    className={`border-b border-gray-50 group ${idx%2===0?'bg-white':'bg-[#FFF8F8]'} ${dragSch===sch.id && dragIdx===idx ? 'opacity-40' : ''} ${dragSch===sch.id && dropIdx===idx && dragIdx!==idx ? '[&>td]:border-t-2 [&>td]:border-t-[#E0197D]' : ''} ${dragSch===sch.id && idx===schRows.length-1 && dropIdx===schRows.length ? '[&>td]:border-b-2 [&>td]:border-b-[#E0197D]' : ''}`}>
                    <td className="border-l border-gray-100 px-3 py-2 whitespace-nowrap text-[12px] font-mono text-right" style={{width:'150px',minWidth:'150px'}}>
                      <input value={row.time||''} onChange={e => updateRow(sch.id, row.id, 'time', e.target.value)}
                        className="w-full bg-transparent outline-none text-right text-[12px] font-mono"/>
                    </td>
                    <td className="border-l border-gray-100 px-3 py-1" style={{minWidth:'180px'}}>
                      <textarea value={row.what||''} onChange={e=>updateRow(sch.id,row.id,'what',e.target.value)}
                        className="w-full bg-transparent outline-none text-right text-[12px] resize-none leading-5 pt-1.5" rows={Math.max(1,Math.ceil((row.what||'').length/25))}/>
                    </td>
                    <td className="border-l border-gray-100 px-3 py-1" style={{minWidth:'130px'}}>
                      <textarea value={row.who||''} onChange={e=>updateRow(sch.id,row.id,'who',e.target.value)}
                        className="w-full bg-transparent outline-none text-right text-[12px] resize-none leading-5 pt-1.5" rows={Math.max(1,Math.ceil((row.who||'').length/20))}/>
                    </td>
                    <td className="border-l border-gray-100 px-3 py-1" style={{minWidth:'130px'}}>
                      <textarea value={row.notes||''} onChange={e=>updateRow(sch.id,row.id,'notes',e.target.value)}
                        className="w-full bg-transparent outline-none text-right text-[12px] text-gray-500 resize-none leading-5 pt-1.5" rows={Math.max(1,Math.ceil((row.notes||'').length/20))}/>
                    </td>
                    <td style={{width:"36px"}} className="align-middle">
                      <div className="flex flex-col items-center justify-center gap-0.5">
                        <span draggable onDragStart={e => { setDragSch(sch.id); setDragIdx(idx); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(row.id)) }}
                          onDragEnd={() => { setDragIdx(null); setDragSch(null); setDropIdx(null) }}
                          title="גרור לשינוי סדר" className="cursor-grab active:cursor-grabbing text-[#E0197D]/50 hover:text-[#E0197D] p-0.5">
                          <i className="ti ti-grip-vertical" style={{fontSize:16}}/>
                        </span>
                        <button onClick={() => addRowAt(sch.id, idx+1)} title="הוסף שורה מתחת" className="text-gray-300 hover:text-[#E0197D] p-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <i className="ti ti-plus" style={{fontSize:11}}/>
                        </button>
                        <button onClick={() => deleteRow(sch.id, row.id)} className="text-gray-300 hover:text-red-500 p-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <i className="ti ti-trash" style={{fontSize:10}}/>
                        </button>
                      </div>
                    </td>
                  </tr>
                  )
                ))}
                  </tbody>
                </table></div>
                <div className="flex border-t border-gray-50">
                  <button onClick={() => addRow(sch.id)}
                    className="flex-1 py-3 text-[12px] text-gray-400 hover:text-[#E0197D] hover:bg-[#FCE4F3] transition-colors flex items-center justify-center gap-1">
                    <i className="ti ti-plus" style={{fontSize:12}}/> הוסף שורה
                  </button>
                  <button onClick={() => addDay(sch.id)}
                    className="flex-1 py-3 text-[12px] text-[#A0106A] hover:bg-[#FCE4F3] transition-colors flex items-center justify-center gap-1 border-r border-gray-50">
                    <i className="ti ti-calendar-plus" style={{fontSize:12}}/> הוסף יום
                  </button>
                </div>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}


function ProductionTasks() {
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [editId, setEditId] = useState(null)
  const [draft, setDraft] = useState({ topic: '', body: '' })
  const [me, setMe] = useState('')
  const [commentsByTask, setCommentsByTask] = useState({})
  const [commentDraft, setCommentDraft] = useState({})
  const [busy, setBusy] = useState(false)

  useEffect(() => { load() }, [])
  async function load() {
    const cachedT = getCached('production:tasks')
    if (cachedT) { setTasks(cachedT.ts || []); setCommentsByTask(cachedT.map || {}); setLoading(false) } else setLoading(true)
    const [prof, { data: ts }, { data: cs }] = await Promise.all([
      getProfile(),
      supabase.from('production_tasks').select('*').order('created_at', { ascending: false }),
      supabase.from('production_task_comments').select('*').order('created_at', { ascending: true }),
    ])
    const user = await getSessionUser()
    if (user) setMe(prof?.full_name || user.email || '')
    setTasks(ts || [])
    const map = {}
    for (const cmt of (cs || [])) { (map[cmt.task_id] = map[cmt.task_id] || []).push(cmt) }
    setCommentsByTask(map)
    setCached('production:tasks', { ts, map })
    setLoading(false)
  }
  function fmtDT(iso) {
    if (!iso) return ''
    const d = new Date(iso)
    const p = n => String(n).padStart(2, '0')
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`
  }
  async function addComment(taskId) {
    const body = (commentDraft[taskId] || '').trim()
    if (!body) return
    const { data, error } = await supabase.from('production_task_comments').insert({ task_id: taskId, author: me, body }).select().single()
    if (error) { alert('שגיאה: ' + error.message); return }
    setCommentsByTask(prev => ({ ...prev, [taskId]: [...(prev[taskId] || []), data] }))
    setCommentDraft(prev => ({ ...prev, [taskId]: '' }))
  }
  async function addTask() {
    const { data, error } = await supabase.from('production_tasks').insert({ topic: '', body: '', author: me }).select().single()
    if (error) { alert('שגיאה: ' + error.message); return }
    setTasks(prev => [data, ...prev])
    setEditId(data.id)
    setDraft({ topic: '', body: '' })
  }
  function startEdit(t) { setEditId(t.id); setDraft({ topic: t.topic || '', body: t.body || '' }) }
  async function saveEdit(t) {
    setBusy(true)
    const { error } = await supabase.from('production_tasks').update({ topic: draft.topic, body: draft.body }).eq('id', t.id)
    setBusy(false)
    if (error) { alert('שגיאה: ' + error.message); return }
    setTasks(prev => prev.map(x => x.id === t.id ? { ...x, topic: draft.topic, body: draft.body } : x))
    setEditId(null)
  }
  async function deleteTask(t) {
    if (!window.confirm('למחוק את המשימה?')) return
    await supabase.from('production_tasks').delete().eq('id', t.id)
    setTasks(prev => prev.filter(x => x.id !== t.id))
    if (editId === t.id) setEditId(null)
  }
  async function toggleDone(t, val) {
    setTasks(prev => prev.map(x => x.id === t.id ? { ...x, done: val } : x))
    const { error } = await supabase.from('production_tasks').update({ done: val }).eq('id', t.id)
    if (error) { setTasks(prev => prev.map(x => x.id === t.id ? { ...x, done: !val } : x)); alert('שגיאה: ' + error.message) }
  }
  async function toggleWord(t, idx) {
    const cur = Array.isArray(t.done_words) ? t.done_words : []
    const next = cur.includes(idx) ? cur.filter(x => x !== idx) : [...cur, idx]
    setTasks(prev => prev.map(x => x.id === t.id ? { ...x, done_words: next } : x))
    const { error } = await supabase.from('production_tasks').update({ done_words: next }).eq('id', t.id)
    if (error) { setTasks(prev => prev.map(x => x.id === t.id ? { ...x, done_words: cur } : x)); alert('שגיאה: ' + error.message) }
  }
  function renderBody(t) {
    const done = new Set(Array.isArray(t.done_words) ? t.done_words : [])
    let wi = -1
    return (t.body || '').split(/(\s+)/).map((part, i) => {
      if (part === '' || /^\s+$/.test(part)) return <span key={i}>{part}</span>
      wi += 1
      const idx = wi
      const isDone = done.has(idx)
      return (
        <span key={i} onClick={() => toggleWord(t, idx)}
          className={`cursor-pointer rounded px-0.5 transition-colors ${isDone ? 'bg-[#FCE4F3] line-through text-[#A0106A]' : 'hover:bg-gray-100'}`}>
          {part}
        </span>
      )
    })
  }

  return (
    <div dir="rtl">
      <div className="flex justify-end mb-3">
        <button onClick={addTask} className="bg-[#E0197D] text-white text-sm px-4 py-2 rounded-lg hover:bg-[#A0106A] flex items-center gap-1">
          <i className="ti ti-plus" /> הוסף משימה
        </button>
      </div>
      {loading ? (
        <div className="text-center text-gray-400 text-[13px] py-8">טוען...</div>
      ) : tasks.length === 0 ? (
        <div className="text-center text-gray-400 text-[13px] py-10 border border-gray-100 rounded-xl">אין משימות עדיין</div>
      ) : (
        <div className="flex flex-col gap-2">
          {[...tasks].sort((a, b) => ((a.done ? 1 : 0) - (b.done ? 1 : 0)) || ((a.created_at || '').localeCompare(b.created_at || ''))).map(t => (
            <div key={t.id} className={`border rounded-xl p-3 bg-white transition-opacity ${t.done ? 'border-gray-200 opacity-60' : 'border-gray-200'}`}>
              {editId === t.id ? (
                <div className="flex flex-col gap-2">
                  <input value={draft.topic} onChange={e => setDraft(d => ({ ...d, topic: e.target.value }))} placeholder="כותרת נושא"
                    className="text-[14px] font-medium px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 outline-none focus:border-[#E0197D] text-right" />
                  <textarea value={draft.body} onChange={e => setDraft(d => ({ ...d, body: e.target.value }))} placeholder="טקסט חופשי..." rows={4}
                    className="text-[13px] px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 outline-none focus:border-[#E0197D] text-right resize-y" />
                  <div className="flex gap-2">
                    <button onClick={() => saveEdit(t)} disabled={busy} className="bg-[#E0197D] text-white text-[12px] px-3 py-1.5 rounded-lg hover:bg-[#A0106A] disabled:opacity-50">{busy ? 'שומר...' : 'שמור'}</button>
                    <button onClick={() => { setEditId(null); if (!t.topic && !t.body) deleteTask(t) }} className="text-[12px] text-gray-500 px-3 py-1.5 rounded-lg border border-gray-200">ביטול</button>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="flex items-start gap-2">
                    <input type="checkbox" checked={!!t.done} onChange={e => toggleDone(t, e.target.checked)}
                      title={t.done ? 'בוטל סימון ביצוע' : 'סמן כבוצע'}
                      className="mt-1 w-4 h-4 cursor-pointer flex-shrink-0" style={{ accentColor: '#E0197D' }} />
                    <div className="flex-1 min-w-0">
                      <div className={`text-[14px] font-bold ${t.done ? 'text-gray-400 line-through' : 'text-gray-800'}`}>{t.topic || '(ללא נושא)'}</div>
                      <div className="text-[11px] text-gray-400 mt-0.5">{t.author ? `מאת ${t.author} · ` : ''}{fmtDT(t.created_at)}</div>
                      {t.body && <div className="text-[13px] text-gray-600 whitespace-pre-wrap mt-1.5 leading-7">{renderBody(t)}</div>}
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button onClick={() => startEdit(t)} title="עריכה" className="text-gray-400 hover:text-[#E0197D] p-1"><i className="ti ti-edit" style={{ fontSize: 16 }} /></button>
                      <button onClick={() => deleteTask(t)} title="מחיקה" className="text-gray-400 hover:text-red-500 p-1"><i className="ti ti-trash" style={{ fontSize: 16 }} /></button>
                    </div>
                  </div>
                  <div className="mt-2 border-t border-gray-100 pt-2">
                    {(commentsByTask[t.id] || []).map(cmt => (
                      <div key={cmt.id} className="text-[12px] mb-1.5">
                        <span className="text-gray-400">{cmt.author || 'אנונימי'} · {fmtDT(cmt.created_at)}</span>
                        <div className="text-gray-700 whitespace-pre-wrap">{cmt.body}</div>
                      </div>
                    ))}
                    <div className="flex items-center gap-2 mt-1">
                      <input value={commentDraft[t.id] || ''} onChange={e => setCommentDraft(prev => ({ ...prev, [t.id]: e.target.value }))}
                        onKeyDown={e => { if (e.key === 'Enter') addComment(t.id) }}
                        placeholder="הוסף תגובה..." className="flex-1 min-w-0 text-[12px] px-2 py-1.5 border border-gray-200 rounded-lg bg-gray-50 outline-none focus:border-[#E0197D] text-right" />
                      <button onClick={() => addComment(t.id)} className="text-[12px] text-[#E0197D] hover:text-[#A0106A] flex-shrink-0">שלח</button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function ProductionPage() {
  const [profile, setProfile] = useState(null)
  const [tab, setTab] = useState(null)
  const rootRef = useRef(null)

  useEffect(() => {
    // הטאב נפתח מיד; הפרופיל (נדרש רק לתכנון פרויקטים) מגיע מהמטמון של הסשן בלי לחסום
    setTab('inquiries')
    getProfile().then(p => { if (p) setProfile(p) })
  }, [])

  function scrollToTop() {
    let el = rootRef.current
    while (el && el !== document.body && el !== document.documentElement) {
      const oy = getComputedStyle(el).overflowY
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 5) {
        el.scrollTo({ top: 0, behavior: 'smooth' })
        return
      }
      el = el.parentElement
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  if (!tab) return null

  const PTABS = [
    { id: 'inquiries', label: 'הפקה טכנית', icon: 'ti-clipboard-list' },
    { id: 'tasks', label: 'משימות', icon: 'ti-checklist' },
    { id: 'plans', label: 'תכנון פרויקטים', icon: 'ti-layout-kanban' },
  ]

  return (
    <div ref={rootRef} className="overflow-x-hidden max-w-full">
      <div className="flex gap-2 mb-4 justify-start" dir="rtl">
        {PTABS.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`text-sm px-4 py-2 rounded-lg border flex items-center gap-1.5 transition-colors ${tab === t.id ? 'bg-[#E0197D] text-white border-[#E0197D]' : 'bg-white border-gray-200 text-gray-600 hover:border-[#E0197D]'}`}>
            <i className={`ti ${t.icon}`} /> {t.label}
          </button>
        ))}
      </div>
      {tab === 'tasks' ? <ProductionTasks />
        : tab === 'plans' ? <ProjectPlansMode profile={profile} />
        : <ProductionInquiries />}
      <button onClick={scrollToTop} title="חזרה לראש העמוד"
        className="fixed bottom-6 left-6 z-50 w-12 h-12 rounded-full bg-[#E0197D] text-white shadow-lg hover:bg-[#A0106A] flex items-center justify-center no-print">
        <i className="ti ti-arrow-up" style={{ fontSize: 22 }} />
      </button>
    </div>
  )
}
