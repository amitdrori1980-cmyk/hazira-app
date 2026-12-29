// HAZIRA-GCAL-REORDERSAVE-V28
// HAZIRA-GCAL-DRAGMOVEDAY-V27
// HAZIRA-GCAL-PRODMATCH-V26
// HAZIRA-GCAL-DAYSWIPE-V25
// HAZIRA-GCAL-CONSTRAINT-COLLAPSE-V20
// HAZIRA-GCAL-MOBILEDAYPOPUP-V23
'use client'
import { useEffect, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { getCached, setCached } from '@/lib/pageCache'
import { getSessionUser, getProfile } from '@/lib/session'

const HE_MONTHS = ['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר']
const HE_DAYS = ['א׳','ב׳','ג׳','ד׳','ה׳','ו׳','ש׳']
const PROD_DAYS = ['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת']
const TYPE_COLOR = { rehearsal:'bg-[#FCE4F3] text-[#A0106A]', show:'bg-[#E1F5EE] text-[#085041]', crew:'bg-[#FAEEDA] text-[#633806]', technical:'bg-[#FAECE7] text-[#4A1B0C]', strike:'bg-[#FAECE7] text-[#4A1B0C]' }
const TYPE_LABEL = { rehearsal:'חזרה', show:'הצגה', crew:'צוות', technical:'טכני', strike:'פירוק' }
const CON_NAME_OVERRIDES = { 'דניאל גמליאלי': 'דונדו', 'דניאל ק': 'דניאל ק' }
const SKETCH_TYPE = 'sketch' // אירוע סקיצה — גלוי למנהלים בלבד
// HAZIRA-GCAL-SKETCH-V9
// HAZIRA-GCAL-DAYLINK-V13
// HAZIRA-GCAL-TODAY-V14
// HAZIRA-GCAL-BTNSTYLE-V16
// HAZIRA-GCAL-VENUEDROPDOWN-V17
// HAZIRA-GCAL-DAYNOTES-V19
function conDisplayName(fullName, firstCount) {
  const key = (fullName || '').trim()
  if (CON_NAME_OVERRIDES[key]) return CON_NAME_OVERRIDES[key]
  const parts = key.split(/\s+/)
  return (firstCount[parts[0]] > 1 && parts[1]) ? parts[0] + ' ' + parts[1][0] : parts[0]
}
function mixHex(a, b, t) {
  const pa = (a || '#000000').replace('#',''), pb = (b || '#ffffff').replace('#','')
  if (pa.length < 6 || pb.length < 6) return a
  const ai = [0,2,4].map(i => parseInt(pa.slice(i,i+2),16))
  const bi = [0,2,4].map(i => parseInt(pb.slice(i,i+2),16))
  const m = ai.map((v,i) => Math.round(v*t + bi[i]*(1-t)))
  return '#' + m.map(v => Math.max(0,Math.min(255,v)).toString(16).padStart(2,'0')).join('')
}

export default function CalendarPage() {
  const router = useRouter()
  const [events, setEvents] = useState([])
  const [profile, setProfile] = useState(null)
  const [calYear, setCalYear] = useState(new Date().getFullYear())
  const [calMonth, setCalMonth] = useState(new Date().getMonth())
  const [selectedDay, setSelectedDay] = useState(null)
  const [mobileDay, setMobileDay] = useState(null)
  const swipeX = useRef(null)
  function shiftDs(ds, delta) {
    const [y, m, d] = String(ds).split('-').map(Number)
    const dt = new Date(y, m - 1, d + delta)
    const p = n => String(n).padStart(2, '0')
    return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`
  }
  const [dayLinks, setDayLinks] = useState({}) // { 'YYYY-MM-DD': {date, schedule_id} }
  const [dayNotes, setDayNotes] = useState({}) // { 'YYYY-MM-DD': 'note text' }
  const [schedules, setSchedules] = useState([]) // general_schedules for the picker
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerSearch, setPickerSearch] = useState('')
  const [linkSaving, setLinkSaving] = useState(false)
  const [flashEv, setFlashEv] = useState(null)
  const [dragId, setDragId] = useState(null)
  const [dragOverId, setDragOverId] = useState(null)
  const [viewMode, setViewMode] = useState('month')
  // HAZIRA-CAL-AGENDA-V1 — בנייד ברירת המחדל היא תצוגת רשימה (Agenda); במחשב אין שינוי
  const [isMobile, setIsMobile] = useState(false)
  const agendaTodayRef = useRef(null)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia('(max-width: 767px)')
    const apply = () => setIsMobile(mq.matches)
    apply()
    if (mq.matches) setViewMode('agenda')
    mq.addEventListener ? mq.addEventListener('change', apply) : mq.addListener(apply)
    return () => { mq.removeEventListener ? mq.removeEventListener('change', apply) : mq.removeListener(apply) }
  }, [])
  useEffect(() => {
    if (viewMode !== 'agenda') return
    const t = setTimeout(() => { agendaTodayRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }, 150)
    return () => clearTimeout(t)
  }, [viewMode, calMonth, calYear])
  const [weekAnchor, setWeekAnchor] = useState(null)
  const [venues, setVenues] = useState([])
  const [selectedVenue, setSelectedVenue] = useState('all')
  const [editingEvent, setEditingEvent] = useState(null)
  const [editForm, setEditForm] = useState({})
  const [savingEdit, setSavingEdit] = useState(false)
  const [eventTypes, setEventTypes] = useState([])
  const [inqRows, setInqRows] = useState([])
  const [inqAdded, setInqAdded] = useState(new Set())
  const [inqBusy, setInqBusy] = useState(null)
  // HAZIRA-GCAL-BTN5
  // HAZIRA-GCAL-AUTOSYNC-V1
  // HAZIRA-GCAL-BACKBTN-V8
  const [savedGoogle, setSavedGoogle] = useState(new Set())
  const [gBusy, setGBusy] = useState(null)
  const [gAllBusy, setGAllBusy] = useState(false)
  const [gAllProgress, setGAllProgress] = useState({ done: 0, total: 0 })
  const [gConn, setGConn] = useState(null)
  const [connecting, setConnecting] = useState(false)
  const [gMsg, setGMsg] = useState('')
  const [gPurging, setGPurging] = useState(false)
  const [constraints, setConstraints] = useState([])
  const [dayTasks, setDayTasks] = useState([])
  const [crewNames, setCrewNames] = useState([])
  const [conForm, setConForm] = useState({ crew_name: '', available: false, notes: '' })
  const [conCrewOpen, setConCrewOpen] = useState(false)
  const [conBusy, setConBusy] = useState(false)
  const [conFormOpen, setConFormOpen] = useState(false)

  async function toggleGoogle(e) {
    if (gBusy) return
    setGBusy(e.id)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { alert('צריך להיות מחובר'); setGBusy(null); return }
      const isSaved = savedGoogle.has(e.id)
      const res = await fetch('/api/google/' + (isSaved ? 'unsave' : 'save'), {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ source_type: 'event', source_id: e.id }),
      })
      const j = await res.json()
      if (res.ok) {
        setSavedGoogle(prev => { const n = new Set(prev); if (j.saved) n.add(e.id); else n.delete(e.id); return n })
      } else {
        alert('שגיאה: ' + (j.error === 'not connected' ? 'צריך לחבר את יומן גוגל קודם (דף הבדיקה)' : (j.error || 'לא ידועה')))
      }
    } catch (err) {
      alert('שגיאה בשמירה ליומן')
    } finally {
      setGBusy(null)
    }
  }

  useEffect(() => {
    const p = new URLSearchParams(window.location.search)
    if (p.get('google') === 'connected') setGMsg('יומן גוגל חובר בהצלחה.')
    else if (p.get('google') === 'error') setGMsg('החיבור ליומן גוגל נכשל. נסה שוב.')
  }, [])

  async function connectGoogle() {
    setConnecting(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { alert('צריך להיות מחובר'); setConnecting(false); return }
      const res = await fetch('/api/google/connect', { headers: { Authorization: 'Bearer ' + session.access_token } })
      const j = await res.json()
      if (j.url) window.location.href = j.url
      else { alert('שגיאה בחיבור'); setConnecting(false) }
    } catch (e) { setConnecting(false) }
  }

  async function disconnectGoogle() {
    if (!window.confirm('לנתק את יומן גוגל? אירועים שכבר נשמרו יישארו ביומן.')) return
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return
      await fetch('/api/google/disconnect', { method: 'POST', headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: '{}' })
      setGConn({ connected: false })
      setSavedGoogle(new Set())
    } catch (e) {}
  }

  async function bulkGoogle(saveMode) {
    if (gAllBusy) return
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) { alert('צריך להיות מחובר'); return }
    const targets = saveMode ? events.filter(e => !savedGoogle.has(e.id)) : events.filter(e => savedGoogle.has(e.id))
    if (targets.length === 0) return
    if (!window.confirm(saveMode ? ('לשמור ' + targets.length + ' אירועים ליומן גוגל?') : ('להסיר ' + targets.length + ' אירועים מיומן גוגל?'))) return
    setGAllBusy(true)
    setGAllProgress({ done: 0, total: targets.length })
    const endpoint = saveMode ? '/api/google/save' : '/api/google/unsave'
    const queue = targets.slice()
    let done = 0
    async function worker() {
      while (queue.length) {
        const e = queue.shift()
        try {
          const res = await fetch(endpoint, { method: 'POST', headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ source_type: 'event', source_id: e.id }) })
          const j = await res.json()
          if (res.ok) {
            setSavedGoogle(prev => { const n = new Set(prev); if (j.saved) n.add(e.id); else n.delete(e.id); return n })
          }
        } catch (err) {}
        done++
        setGAllProgress({ done, total: targets.length })
      }
    }
    const N = Math.min(4, targets.length)
    const workers = []
    for (let i = 0; i < N; i++) workers.push(worker())
    await Promise.all(workers)
    setGAllBusy(false)
  }

  async function purgeGoogle() {
    if (gPurging || gAllBusy) return
    if (!window.confirm('פעולה זו תמחק מיומן גוגל את כל האירועים שהאפליקציה יצרה (לא נוגע ביומן האישי שלך). להמשיך?')) return
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) { alert('צריך להיות מחובר'); return }
    setGPurging(true)
    setGMsg('מנקה אירועים מיומן גוגל...')
    try {
      const res = await fetch('/api/google/purge', { method: 'POST', headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: '{}' })
      const j = await res.json()
      if (res.ok && j.purged) {
        setSavedGoogle(new Set())
        setGMsg('נמחקו ' + (j.deleted || 0) + ' אירועים מגוגל. עכשיו אפשר ללחוץ "שמור את כל היומן" כדי לרשום מחדש.')
      } else {
        setGMsg('שגיאה בניקוי: ' + (j.error || res.status))
      }
    } catch (e) {
      setGMsg('שגיאה בניקוי: ' + (e && e.message ? e.message : String(e)))
    }
    setGPurging(false)
  }

  const getTypeStyle = v => { const t = eventTypes.find(t => t.value === v); return t ? t.color : 'bg-gray-100 text-gray-600' }
  const getTypeLabel = v => { const t = eventTypes.find(t => t.value === v); return t ? t.label : v }
  const getTypeColors = v => {
    const t = eventTypes.find(t => t.value === v)
    const c = (t && t.color) || ''
    const bg = (c.match(/bg-\[(#[0-9a-fA-F]+)\]/) || [])[1] || '#f3f4f6'
    const text = (c.match(/text-\[(#[0-9a-fA-F]+)\]/) || [])[1] || '#4b5563'
    const dot = mixHex(text, bg, 0.55)
    return { bg, text, dot }
  }

  // HAZIRA-GCAL-FASTLOAD-V29: הצגה מיידית מהמטמון, ואז כל השאילתות במקביל (היו 11 בטור)
  function applyLoaded(d) {
    const p = d.p
    setProfile(p)
    setEvents(p?.is_manager ? (d.events || []) : (d.events || []).filter(e => e.type !== SKETCH_TYPE))
    setVenues((d.vs||[]).map(v => v.name))
    setEventTypes(d.ts || [])
    setInqRows(d.pe || [])
    setSavedGoogle(new Set((d.gl || []).map(r => r.source_id)))
    setConstraints(d.cons || [])
    setDayTasks(d.dtk || [])
    const dlMap = {}; (d.dl || []).forEach(r => { if (!dlMap[r.date]) dlMap[r.date] = []; dlMap[r.date].push(r) }); setDayLinks(dlMap)
    const dnMap = {}; (d.dn || []).forEach(r => { if (r.note != null) dnMap[r.date] = r.note }); setDayNotes(dnMap)
    setSchedules(d.gs || [])
    const opsSet = new Set((d.ops || []).map(o => o.user_id))
    const merged = []; const seen = new Set()
    ;(d.profs || []).forEach(p => { if (!p.full_name) return; if (opsSet.has(p.id)) return; if ((p.dept || '').trim() === 'תפעול') return; const k = p.full_name.trim(); if (seen.has(k)) return; seen.add(k); merged.push(p.full_name.trim()) })
    ;(d.cm || []).forEach(m => { if (!m.full_name) return; const k = m.full_name.trim(); if (seen.has(k)) return; seen.add(k); merged.push(m.full_name.trim()) })
    const firstCount = {}
    merged.forEach(fn => { const f = fn.split(/\s+/)[0]; firstCount[f] = (firstCount[f] || 0) + 1 })
    setCrewNames(merged.map(fn => conDisplayName(fn, firstCount)).sort((a, b) => a.localeCompare(b, 'he')))
  }
  useEffect(() => {
    async function load() {
      const cached = getCached('calendar:all')
      if (cached) applyLoaded(cached)
      const [p, { data: events }, { data: vs }, { data: ts }, { data: pe }, { data: gl }, { data: cons }, { data: dtk }, { data: dl }, { data: dn }, { data: gs }, { data: profs }, { data: cm }, { data: ops }] = await Promise.all([
        getProfile(),
        supabase.from('events').select('*').order('date'),
        supabase.from('venues').select('name').order('sort_order'),
        supabase.from('event_types').select('*').order('sort_order'),
        supabase.from('production_events').select('event_name, date').is('deleted_at', null),
        supabase.from('google_calendar_links').select('source_id').eq('source_type', 'event'),
        supabase.from('crew_constraints').select('*').order('date'),
        supabase.from('tasks').select('*').not('due_date', 'is', null),
        supabase.from('day_links').select('*'),
        supabase.from('calendar_day_notes').select('date, note'),
        supabase.from('general_schedules').select('id,title,venue').order('title'),
        supabase.from('profiles').select('id,full_name,dept').order('full_name'),
        supabase.from('crew_members').select('id,full_name').order('full_name'),
        supabase.from('user_area_access').select('user_id').eq('area', 'operations'),
      ])
      applyLoaded(setCached('calendar:all', { p, events, vs, ts, pe, gl, cons, dtk, dl, dn, gs, profs, cm, ops }))
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (session) {
          const st = await fetch('/api/google/status', { headers: { Authorization: 'Bearer ' + session.access_token } })
          if (st.ok) setGConn(await st.json())
          fetch('/api/google/sync', { method: 'POST', headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: '{}' })
        }
      } catch (e) {}
    }
    load()
  }, [])

  async function loadConstraints() {
    const { data } = await supabase.from('crew_constraints').select('*').order('date')
    setConstraints(data || [])
  }
  function tasksForDay(ds) {
    return (dayTasks || []).filter(t => t.due_date === ds)
  }
  // אילוצי-יום עם שם צוות אמיתי בלבד (מסננים רשומות טכניות שנוצרו מאירועים)
  function dayConstraints(ds) {
    return (constraints || []).filter(c =>
      c.crew_name && c.crew_name.trim() &&
      (c.date === ds || (c.date_to && ds >= c.date && ds <= c.date_to))
    )
  }
  async function addConstraint(ds) {
    if (!conForm.crew_name.trim() || conBusy) return
    setConBusy(true)
    const { error } = await supabase.from('crew_constraints').insert({
      crew_member_id: null,
      crew_name: conForm.crew_name.trim(),
      date: ds,
      available: conForm.available,
      notes: conForm.notes || '',
    })
    setConBusy(false)
    if (error) { alert('שגיאה בהוספת אילוץ: ' + error.message); return }
    setConForm({ crew_name: '', available: false, notes: '' })
    setConCrewOpen(false)
    await loadConstraints()
  }
  async function toggleConstraint(c) {
    await supabase.from('crew_constraints').update({ available: !c.available }).eq('id', c.id)
    setConstraints(prev => prev.map(x => x.id === c.id ? { ...x, available: !c.available } : x))
  }
  async function deleteConstraint(c) {
    if (!window.confirm('למחוק את האילוץ של ' + c.crew_name + '?')) return
    await supabase.from('crew_constraints').delete().eq('id', c.id)
    setConstraints(prev => prev.filter(x => x.id !== c.id))
  }

  const normName = s => (s || '').trim().replace(/\s+/g, ' ')
  const inInq = e => inqAdded.has(e.id) || inqRows.some(r => normName(r.event_name) === normName(e.title) && (r.date || '') === (e.date || ''))
  function addToInquiries(e) {
    const name = (e.title || '').trim()
    if (!name) return
    const params = new URLSearchParams()
    params.set('inq', name)
    if (e.date) params.set('date', e.date)
    if (e.venue) params.set('venue', e.venue)
    router.push('/dashboard/production?' + params.toString())
  }

  const today = new Date()
  const firstDay = new Date(calYear, calMonth, 1).getDay()
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate()
  const daysInPrev = new Date(calYear, calMonth, 0).getDate()

  function changeMonth(dir) {
    let m = calMonth + dir, y = calYear
    if (m > 11) { m = 0; y++ }
    if (m < 0)  { m = 11; y-- }
    setCalMonth(m); setCalYear(y); setSelectedDay(null)
  }

  function buildWeekCells(anchorDs) {
    const [ay, am, ad] = anchorDs.split('-').map(Number)
    const base = new Date(ay, am - 1, ad)
    base.setDate(base.getDate() - base.getDay())
    const wk = []
    for (let j = 0; j < 7; j++) {
      const dt = new Date(base); dt.setDate(base.getDate() + j)
      wk.push({ d: dt.getDate(), ds: dateStr(dt.getFullYear(), dt.getMonth(), dt.getDate()), inMonth: true })
    }
    return wk
  }

  function exportWeekPdf() {
    const wk = buildWeekCells(weekAnchor || selectedDay || todayDs)
    const dayBlocks = wk.map(c => {
      const evs = filteredEvents
        .filter(e => e.date === c.ds || (e.end_date && e.end_date >= e.date && c.ds >= e.date && c.ds <= e.end_date))
        .sort((a, b) => {
          const ao = a.sort_order, bo = b.sort_order
          if (ao != null && bo != null && ao !== bo) return ao - bo
          if (ao != null && bo == null) return -1
          if (ao == null && bo != null) return 1
          if (a.type === 'show' && b.type !== 'show') return -1
          if (a.type !== 'show' && b.type === 'show') return 1
          return (a.time || '').localeCompare(b.time || '')
        })
      const [yy, mm, dd] = c.ds.split('-').map(Number)
      const dow = new Date(yy, mm - 1, dd).getDay()
      const header = `יום ${HE_DAYS[dow]} · ${dd} ${HE_MONTHS[mm - 1]}`
      const evHtml = evs.length ? evs.map(e => {
        const col = getTypeColors(e.type)
        return `<div style="background:${col.bg};color:${col.text};padding:4px 8px;border-radius:6px;margin-bottom:4px;font-size:12px">${e.time ? e.time.slice(0,5) + ' · ' : ''}${e.title || ''}${e.venue ? ' · ' + e.venue : ''}${e.type ? ' · ' + getTypeLabel(e.type) : ''}</div>`
      }).join('') : `<div style="color:#bbb;font-size:11px">אין אירועים</div>`
      const wp = dayConstraints(c.ds).filter(x => x.available)
      const wa = dayConstraints(c.ds).filter(x => !x.available)
      let avail = ''
      if (wp.length || wa.length) {
        avail = `<div style="margin-top:6px;padding-top:6px;border-top:1px solid #F3C9E2;font-size:11px">`
        if (wp.length) avail += `<div style="color:#085041">נמצאים: ${wp.map(a => a.crew_name).join(', ')}</div>`
        if (wa.length) avail += `<div style="color:#C0392B">לא נמצאים: ${wa.map(a => a.crew_name).join(', ')}</div>`
        avail += `</div>`
      }
      return `<td style="vertical-align:top;border:1px solid #eee;padding:8px;width:14.28%">
        <div style="font-weight:bold;color:#A0106A;font-size:12px;margin-bottom:6px;border-bottom:2px solid #E0197D;padding-bottom:4px">${header}</div>
        ${evHtml}${avail}</td>`
    }).join('')
    const label = `${wk[0].d} ${HE_MONTHS[Number(wk[0].ds.split('-')[1]) - 1]} – ${wk[6].d} ${HE_MONTHS[Number(wk[6].ds.split('-')[1]) - 1]}`
    const win = window.open('', '_blank')
    win.document.write(`<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><title>יומן שבועי ${label}</title>
      <style>@page{size:A4 landscape;margin:12mm} body{font-family:Arial,sans-serif;direction:rtl} h1{color:#E0197D;font-size:18px;text-align:center;margin:0 0 12px} table{width:100%;border-collapse:collapse;table-layout:fixed}</style>
      </head><body>
      <h1>יומן שבועי · ${label}</h1>
      <table><tr>${dayBlocks}</tr></table>
      <script>window.onload=function(){window.print()}</script>
      </body></html>`)
    win.document.close()
  }

  function navigate(dir) {
    if (viewMode === 'week') {
      const a = weekAnchor || selectedDay || todayDs
      const [ay, am, ad] = a.split('-').map(Number)
      const dt = new Date(ay, am - 1, ad); dt.setDate(dt.getDate() + dir * 7)
      setWeekAnchor(dateStr(dt.getFullYear(), dt.getMonth(), dt.getDate()))
    } else {
      changeMonth(dir)
    }
  }

  // מעבר חודש בגלילה/החלקה מעל היומן
  const gridRef = useRef(null)
  const wheelAcc = useRef(0)
  const wheelTime = useRef(0)
  const wheelLock = useRef(false)
  const touchStart = useRef(null)
  const detailRef = useRef(null)
  const detailTouch = useRef(null)
  useEffect(() => {
    const el = gridRef.current
    if (!el) return
    function onTouchStart(e) {
      touchStart.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null
    }
    function onTouchEnd(e) {
      const st = touchStart.current
      touchStart.current = null
      if (!st || wheelLock.current) return
      const t = e.changedTouches[0]
      const dx = t.clientX - st.x, dy = t.clientY - st.y
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        wheelLock.current = true
        changeMonth(dx > 0 ? 1 : -1)
        setTimeout(() => { wheelLock.current = false }, 500)
      }
    }
    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchend', onTouchEnd, { passive: true })
    return () => {
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchend', onTouchEnd)
    }
  }, [calMonth, calYear])

  function dateStr(y, m, d) {
    return `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`
  }

  function shiftSelectedDay(dir) {
    if (!selectedDay) return
    const [yy, mm, dd] = selectedDay.split('-').map(Number)
    const dt = new Date(yy, mm - 1, dd); dt.setDate(dt.getDate() + dir)
    setSelectedDay(dateStr(dt.getFullYear(), dt.getMonth(), dt.getDate()))
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const day = params.get('day')
    if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) {
      const [yy, mm] = day.split('-').map(Number)
      setCalYear(yy); setCalMonth(mm - 1)
      openDay(day)
      const ev = params.get('ev')
      if (ev) {
        setFlashEv(decodeURIComponent(ev).trim())
        setTimeout(() => setFlashEv(null), 4000)
      }
    }
  }, [])

  function openDay(ds) {
    setSelectedDay(ds)
    try { window.history.pushState({ haziraDay: ds }, '') } catch (e) {}
  }

  // סגירת בורר הלוזים במעבר בין ימים
  useEffect(() => { setPickerOpen(false); setPickerSearch('') }, [selectedDay])

  const scheduleTitle = sid => { const s = schedules.find(x => x.id === sid); return s ? s.title : 'לוז' }
  const daySched = ds => dayLinks[ds] || []

  async function saveDayNote(ds, val) {
    const v = (val || '').trim()
    setDayNotes(prev => { const n = { ...prev }; if (v) n[ds] = v; else delete n[ds]; return n })
    if (v) {
      await supabase.from('calendar_day_notes').upsert({ date: ds, note: v, updated_at: new Date().toISOString() }, { onConflict: 'date' })
    } else {
      await supabase.from('calendar_day_notes').delete().eq('date', ds)
    }
  }

  async function addDaySchedule(sid) {
    if (!selectedDay) return
    if (daySched(selectedDay).some(l => l.schedule_id === sid)) return // כבר מקושר
    setLinkSaving(true)
    const { data } = await supabase.from('day_links')
      .insert({ date: selectedDay, schedule_id: sid, updated_at: new Date().toISOString() }).select().single()
    if (data) setDayLinks(prev => ({ ...prev, [selectedDay]: [ ...(prev[selectedDay] || []), data ] }))
    setPickerSearch('')
    setLinkSaving(false)
  }

  async function removeDaySchedule(linkId) {
    if (!selectedDay) return
    setLinkSaving(true)
    await supabase.from('day_links').delete().eq('id', linkId)
    setDayLinks(prev => ({ ...prev, [selectedDay]: (prev[selectedDay] || []).filter(l => l.id !== linkId) }))
    setLinkSaving(false)
  }

  function closeDay() {
    if (typeof window !== 'undefined' && window.history.state && window.history.state.haziraDay) window.history.back()
    else setSelectedDay(null)
  }
  useEffect(() => {
    function onPop() { setSelectedDay(null) }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    if (!selectedDay) return
    function onStart(e) { detailTouch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null }
    function onEnd(e) {
      const st = detailTouch.current; detailTouch.current = null
      if (!st) return
      const t = e.changedTouches[0]
      const dx = t.clientX - st.x, dy = t.clientY - st.y
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) shiftSelectedDay(dx > 0 ? 1 : -1)
    }
    window.addEventListener('touchstart', onStart, { passive: true })
    window.addEventListener('touchend', onEnd, { passive: true })
    return () => { window.removeEventListener('touchstart', onStart); window.removeEventListener('touchend', onEnd) }
  }, [selectedDay])

  const filteredEvents = selectedVenue === 'all'
    ? events
    : events.filter(e => e.venue === selectedVenue)

  // ---- בניית שבועות + פסים מתפרסים לאירועים מתמשכים ----
  const todayDs = dateStr(today.getFullYear(), today.getMonth(), today.getDate())
  const wkAnchor = weekAnchor || selectedDay || todayDs
  let weeks = []
  if (viewMode === 'week') {
    weeks = [buildWeekCells(wkAnchor)]
  } else {
    const totalCells = Math.ceil((firstDay + daysInMonth) / 7) * 7
    for (let i = 0; i < totalCells; i += 7) {
      const wk = []
      for (let j = 0; j < 7; j++) {
        const dt = new Date(calYear, calMonth, (i + j) - firstDay + 1)
        wk.push({ d: dt.getDate(), ds: dateStr(dt.getFullYear(), dt.getMonth(), dt.getDate()), inMonth: dt.getMonth() === calMonth && dt.getFullYear() === calYear })
      }
      weeks.push(wk)
    }
  }
  const weekLabel = weeks[0]
    ? `${weeks[0][0].d} ${HE_MONTHS[Number(weeks[0][0].ds.split('-')[1]) - 1]} – ${weeks[0][6].d} ${HE_MONTHS[Number(weeks[0][6].ds.split('-')[1]) - 1]}`
    : ''
  const weekData = weeks.map(week => {
    const wStart = week[0].ds, wEnd = week[6].ds
    const segs = filteredEvents
      .filter(e => { const en = (e.end_date && e.end_date >= e.date ? e.end_date : e.date); return e.date && e.date <= wEnd && en >= wStart })
      .map(e => {
        const s = e.date, en = (e.end_date && e.end_date >= e.date ? e.end_date : e.date)
        let sc = 0; while (sc < 7 && week[sc].ds < s) sc++
        let ec = 6; while (ec >= 0 && week[ec].ds > en) ec--
        return { event: e, startCol: sc, endCol: ec, isStart: s >= wStart, isEnd: en <= wEnd }
      })
      .filter(seg => seg.startCol <= seg.endCol)
    segs.sort((a, b) => {
      if ((a.event.type === 'show') !== (b.event.type === 'show')) return a.event.type === 'show' ? -1 : 1
      if (a.startCol !== b.startCol) return a.startCol - b.startCol
      return (b.endCol - b.startCol) - (a.endCol - a.startCol)
    })
    const lanes = []
    segs.forEach(seg => {
      let lane = 0
      while (true) {
        const occ = lanes[lane] || (lanes[lane] = [])
        if (occ.every(o => seg.endCol < o.startCol || seg.startCol > o.endCol)) { occ.push(seg); seg.lane = lane; break }
        lane++
      }
    })
    return { week, segs, laneCount: Math.max(lanes.length, 1) }
  })

  const selectedEvents = selectedDay
    ? filteredEvents
        .filter(e => e.date === selectedDay || (e.end_date && e.end_date >= e.date && selectedDay >= e.date && selectedDay <= e.end_date))
        .sort((a, b) => {
          const ao = a.sort_order, bo = b.sort_order
          if (ao != null && bo != null && ao !== bo) return ao - bo
          if (ao != null && bo == null) return -1
          if (ao == null && bo != null) return 1
          // הצגות (ירוק) תמיד למעלה
          if (a.type === 'show' && b.type !== 'show') return -1
          if (a.type !== 'show' && b.type === 'show') return 1
          // אחר כך לפי שעה
          return (a.time || '').localeCompare(b.time || '')
        })
    : []

  function dsToLocal(ds){ const a=String(ds).split('-').map(Number); return new Date(a[0],a[1]-1,a[2],12) }
  function localToDs(dt){ const p=n=>String(n).padStart(2,'0'); return dt.getFullYear()+'-'+p(dt.getMonth()+1)+'-'+p(dt.getDate()) }
  function addDaysDs(ds,n){ const dt=dsToLocal(ds); dt.setDate(dt.getDate()+n); return localToDs(dt) }
  function daysBetweenDs(a,b){ return Math.round((dsToLocal(b)-dsToLocal(a))/86400000) }
  async function moveEventToDay(ds){
    if(!dragId){ return }
    const ev=events.find(e=>e.id===dragId)
    if(!ev || (ev.date||'')===ds){ setDragId(null); setDragOverId(null); return }
    const patch={ date: ds }
    if(ev.end_date && ev.date){ patch.end_date = addDaysDs(ev.end_date, daysBetweenDs(ev.date, ds)) }
    setEvents(prev=>prev.map(e=>e.id===dragId?{...e,...patch}:e))
    const movedId=dragId; setDragId(null); setDragOverId(null)
    const { error } = await supabase.from('events').update(patch).eq('id', movedId)
    if(error) alert('שגיאה בשמירת התאריך: '+error.message)
  }

  async function reorderEventsInDay(ds, targetId) {
    if (!dragId || dragId === targetId) { setDragId(null); return }
    const list = filteredEvents
      .filter(e => e.date === ds || (e.end_date && e.end_date >= e.date && ds >= e.date && ds <= e.end_date))
      .sort((a, b) => {
        const ao = a.sort_order, bo = b.sort_order
        if (ao != null && bo != null && ao !== bo) return ao - bo
        if (ao != null && bo == null) return -1
        if (ao == null && bo != null) return 1
        if (a.type === 'show' && b.type !== 'show') return -1
        if (a.type !== 'show' && b.type === 'show') return 1
        return (a.time || '').localeCompare(b.time || '')
      })
    const from = list.findIndex(e => e.id === dragId)
    const to = list.findIndex(e => e.id === targetId)
    if (from < 0 || to < 0) { setDragId(null); return }
    const reordered = [...list]
    const [moved] = reordered.splice(from, 1)
    reordered.splice(to, 0, moved)
    const updates = reordered.map((e, i) => ({ id: e.id, sort_order: i }))
    setEvents(prev => prev.map(e => { const u = updates.find(x => x.id === e.id); return u ? { ...e, sort_order: u.sort_order } : e }))
    setDragId(null)
    const results = await Promise.all(updates.map(u => supabase.from('events').update({ sort_order: u.sort_order }).eq('id', u.id)))
    const firstErr = results.find(r => r.error)
    if (firstErr) alert('שגיאה בשמירת הסדר: ' + firstErr.error.message)
  }

  async function reorderDayEvents(targetId) {
    if (!dragId || dragId === targetId) { setDragId(null); return }
    const list = selectedEvents
    const from = list.findIndex(e => e.id === dragId)
    const to = list.findIndex(e => e.id === targetId)
    if (from < 0 || to < 0) { setDragId(null); return }
    const reordered = [...list]
    const [moved] = reordered.splice(from, 1)
    reordered.splice(to, 0, moved)
    const updates = reordered.map((e, i) => ({ id: e.id, sort_order: i }))
    setEvents(prev => prev.map(e => { const u = updates.find(x => x.id === e.id); return u ? { ...e, sort_order: u.sort_order } : e }))
    setDragId(null)
    const results = await Promise.all(updates.map(u => supabase.from('events').update({ sort_order: u.sort_order }).eq('id', u.id)))
    const firstErr = results.find(r => r.error)
    if (firstErr) alert('שגיאה בשמירת הסדר: ' + firstErr.error.message)
  }

  async function exportExcel() {
    const XLSX = await import('xlsx-js-style')
    const monthStr = String(calMonth + 1).padStart(2, '0')
    const prefix = `${calYear}-${monthStr}`
    const toExport = filteredEvents
      .filter(e => e.date?.startsWith(prefix))
      .sort((a, b) => a.date > b.date ? 1 : -1)
    const hStyle = { font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 12 }, fill: { fgColor: { rgb: 'E0197D' } }, alignment: { horizontal: 'right', vertical: 'center', readingOrder: 2 }, border: { bottom: { style: 'thin', color: { rgb: 'CCCCCC' } } } }
    const cStyle = { alignment: { horizontal: 'right', vertical: 'center', readingOrder: 2, wrapText: true }, border: { bottom: { style: 'thin', color: { rgb: 'EEEEEE' } } } }
    const aStyle = { fill: { fgColor: { rgb: 'FCE4F3' } }, alignment: { horizontal: 'right', vertical: 'center', readingOrder: 2, wrapText: true }, border: { bottom: { style: 'thin', color: { rgb: 'EEEEEE' } } } }
    const wsData = [['תאריך', 'שעה', 'שם האירוע', 'סוג', 'אולם', 'תיאור'].map(h => ({ v: h, s: hStyle }))]
    toExport.forEach((e, i) => { const s = i % 2 === 0 ? cStyle : aStyle; wsData.push([{ v: e.date||'', s }, { v: e.time||'', s }, { v: e.title||'', s }, { v: e.type||'', s }, { v: e.venue||'', s }, { v: e.description||'', s }]) })
    const ws = XLSX.utils.aoa_to_sheet(wsData)
    ws['!cols'] = [{ wch: 14 }, { wch: 8 }, { wch: 30 }, { wch: 16 }, { wch: 18 }, { wch: 35 }]
    ws['!rows'] = [{ hpt: 22 }, ...toExport.map(() => ({ hpt: 18 }))]
    const wb = XLSX.utils.book_new()
    wb.Workbook = { Views: [{ RTL: true }] }
    XLSX.utils.book_append_sheet(wb, ws, 'יומן')
    const venueSuffix = selectedVenue === 'all' ? 'all' : selectedVenue
    XLSX.writeFile(wb, `calendar_${prefix}_${venueSuffix}.xlsx`)
  }

  async function gAutoSave(id) {
    if (!id) return
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return
      await fetch('/api/google/save', { method: 'POST', headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ source_type: 'event', source_id: id }) })
      setSavedGoogle(prev => { const n = new Set(prev); n.add(id); return n })
    } catch (e) {}
  }
  async function gAutoRemove(id) {
    if (!id) return
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return
      await fetch('/api/google/unsave', { method: 'POST', headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ source_type: 'event', source_id: id }) })
      setSavedGoogle(prev => { const n = new Set(prev); n.delete(id); return n })
    } catch (e) {}
  }

  async function saveEventEdit() {
    if (!editingEvent) return
    setSavingEdit(true)
    const old = events.find(e => e.id === editingEvent)
    await supabase.from('events').update({
      title: editForm.title,
      date: editForm.date,
      end_date: editForm.end_date || null,
      time: editForm.time || null,
      type: editForm.type,
      venue: (editForm.venue && editForm.venue !== 'אירועים מקבילים') ? editForm.venue : null,
      description: editForm.description || null,
    }).eq('id', editingEvent)
    // סנכרון השינוי להפקה הטכנית — לפי האירוע התואם (התאמה לפי שם+תאריך ישנים)
    if (old) {
      const oldTitle = (old.title || '').trim()
      const oldDate = old.date || null
      const newTitle = (editForm.title || '').trim()
      const newDate = editForm.date || null
      let pq = supabase.from('production_events').select('id, event_name, date').is('deleted_at', null)
      if (oldDate) pq = pq.eq('date', oldDate)
      const { data: prows } = await pq
      const pmatch = (prows || []).find(r => (r.event_name || '').trim() === oldTitle)
      if (pmatch) {
        const pupd = { event_name: editForm.title, date: newDate }
        if (editForm.type) pupd.type = editForm.type
        const pvenue = (editForm.venue && editForm.venue !== 'אירועים מקבילים') ? editForm.venue : ''
        if (pvenue) pupd.venue = pvenue
        await supabase.from('production_events').update(pupd).eq('id', pmatch.id)
      }
      if (oldDate && (oldTitle !== newTitle || oldDate !== newDate)) {
        await supabase.from('crew_constraints')
          .update({ notes: editForm.title, date: newDate })
          .eq('date', oldDate).eq('notes', old.title).eq('available', true).is('crew_member_id', null)
      }
    }
    setEvents(prev => prev.map(e => e.id === editingEvent ? { ...e, ...editForm } : e))
    gAutoSave(editingEvent)
    setEditingEvent(null)
    setSavingEdit(false)
  }

  return (
    <div className="w-full">
      <div dir="rtl" className="flex flex-wrap justify-between items-center gap-2 mb-3">
        <div className="flex items-center gap-2">
          {gConn && gConn.connected ? (
            <>
              <span className="text-[12px] text-green-700">יומן גוגל מחובר{gConn.email ? ' (' + gConn.email + ')' : ''}</span>
              <button onClick={disconnectGoogle} className="text-[12px] text-gray-400 hover:text-red-500 underline">נתק</button>
            </>
          ) : (
            <button onClick={connectGoogle} disabled={connecting}
              className="text-[12px] px-3 py-1.5 rounded-lg border border-[#E0197D] text-[#E0197D] bg-white flex items-center gap-1.5 disabled:opacity-50">
              <span className="font-bold">G</span>{connecting ? 'מתחבר...' : 'חבר יומן גוגל'}
            </button>
          )}
        </div>
        {gConn && gConn.connected && (() => {
          const allSavedAll = events.length > 0 && events.every(e => savedGoogle.has(e.id))
          return (
            <button onClick={() => bulkGoogle(!allSavedAll)} disabled={gAllBusy || events.length === 0}
              className={`text-[12px] px-3 py-1.5 rounded-lg border flex items-center gap-1.5 ${allSavedAll ? 'border-[#E0197D] text-[#E0197D] bg-white' : 'bg-[#E0197D] text-white border-[#E0197D]'} disabled:opacity-50`}>
              <span className="font-bold">G</span>
              {gAllBusy ? ('מסנכרן ' + gAllProgress.done + '/' + gAllProgress.total + '...') : (allSavedAll ? 'הסר את כל היומן מגוגל' : 'שמור את כל היומן ליומן גוגל')}
            </button>
          )
        })()}
        {gConn && gConn.connected && (
          <button onClick={purgeGoogle} disabled={gPurging || gAllBusy}
            className="text-[12px] px-3 py-1.5 rounded-lg border border-red-300 text-red-500 bg-white flex items-center gap-1.5 disabled:opacity-50">
            <i className="ti ti-trash" style={{ fontSize: 14 }} />
            {gPurging ? 'מנקה...' : 'נקה הכל מגוגל'}
          </button>
        )}
      </div>
      {gMsg && <div dir="rtl" className="mb-3 p-2 rounded-lg bg-[#FCE4F3] text-[#A0106A] text-[12px] text-center">{gMsg}</div>}
      <div ref={gridRef} className={`bg-white border border-gray-100 rounded-xl p-5 mb-3 ${selectedDay ? 'hidden' : ''}`}>
        {/* Header */}
        <div className="flex items-center justify-between mb-4 gap-2 flex-wrap">
          <button onClick={exportExcel} className="text-sm text-[#E0197D] px-3 py-1 border border-[#E0197D] rounded-lg hover:bg-[#FCE4F3] flex items-center gap-1">
            <i className="ti ti-table-export" style={{fontSize:13}}/> ייצוא
          </button>
          <div className="flex items-center gap-1">
            <button onClick={() => navigate(-1)} className="text-gray-400 hover:text-[#E0197D] p-1 rounded-lg hover:bg-gray-50">
              <i className="ti ti-chevron-right" style={{fontSize:20}}/>
            </button>
            <span className="text-base font-semibold text-[#E0197D] text-center min-w-[130px]">
              {viewMode === 'week' ? weekLabel : `${HE_MONTHS[calMonth]} ${calYear}`}
            </span>
            <button onClick={() => navigate(1)} className="text-gray-400 hover:text-[#E0197D] p-1 rounded-lg hover:bg-gray-50">
              <i className="ti ti-chevron-left" style={{fontSize:20}}/>
            </button>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center border border-[#E0197D] rounded-lg overflow-hidden">
              <button onClick={() => setViewMode('agenda')} className={`md:hidden text-[12px] px-3 py-1 ${viewMode === 'agenda' ? 'bg-[#E0197D] text-white' : 'bg-white text-[#E0197D] hover:bg-[#FCE4F3]'}`}>רשימה</button>
              <button onClick={() => setViewMode('month')} className={`text-[12px] px-3 py-1 ${viewMode === 'month' ? 'bg-[#E0197D] text-white' : 'bg-white text-[#E0197D] hover:bg-[#FCE4F3]'}`}>חודשי</button>
              <button onClick={() => { setViewMode('week'); setWeekAnchor(selectedDay || todayDs) }} className={`text-[12px] px-3 py-1 ${viewMode === 'week' ? 'bg-[#E0197D] text-white' : 'bg-white text-[#E0197D] hover:bg-[#FCE4F3]'}`}>שבועי</button>
            </div>
            <button onClick={() => { const [ty, tm] = todayDs.split('-').map(Number); setCalYear(ty); setCalMonth(tm - 1); setWeekAnchor(todayDs); setSelectedDay(null) }}
              className="text-[12px] px-3 py-1 rounded-lg border border-[#E0197D] text-[#E0197D] bg-white hover:bg-[#FCE4F3]">היום</button>
            {viewMode === 'week' && (
              <button onClick={exportWeekPdf} title="ייצוא PDF של השבוע"
                className="flex items-center gap-1 text-[12px] px-3 py-1 rounded-lg border border-[#E0197D] text-[#E0197D] bg-white hover:bg-[#FCE4F3]">
                <i className="ti ti-file-type-pdf" style={{ fontSize: 14 }} /> PDF
              </button>
            )}
          </div>
        </div>

        {/* Venue filter */}
        {venues.length > 0 && (
          <div className="flex justify-end mb-4">
            <select value={selectedVenue} onChange={e => setSelectedVenue(e.target.value)}
              className="text-[13px] px-3 py-1.5 rounded-lg border border-[#E0197D] text-[#E0197D] bg-white outline-none focus:border-[#A0106A] cursor-pointer">
              <option value="all">כל האולמות</option>
              {venues.map(v => <option key={v} value={v}>{v}</option>)}
            </select>
          </div>
        )}

        {/* AGENDA (נייד): רשימה לפי ימים של החודש המוצג */}
        {viewMode === 'agenda' && (() => {
          const monthEvents = filteredEvents.filter(e => {
            const start = e.date || ''
            const end = (e.end_date && e.end_date >= start) ? e.end_date : start
            const mStart = dateStr(calYear, calMonth, 1)
            const mEnd = dateStr(calYear, calMonth, daysInMonth)
            return start <= mEnd && end >= mStart
          })
          const days = []
          for (let d = 1; d <= daysInMonth; d++) {
            const ds = dateStr(calYear, calMonth, d)
            const evs = monthEvents
              .filter(e => e.date === ds || (e.end_date && e.end_date >= e.date && ds >= e.date && ds <= e.end_date))
              .sort((a, b) => {
                if (a.type === 'show' && b.type !== 'show') return -1
                if (a.type !== 'show' && b.type === 'show') return 1
                return (a.time || '').localeCompare(b.time || '')
              })
            const cons = dayConstraints(ds)
            const scheds = dayLinks[ds] || []
            const nTasks = tasksForDay(ds).length
            const note = dayNotes[ds]
            if (evs.length || scheds.length || nTasks || cons.length || note) days.push({ d, ds, evs, cons, scheds, nTasks, note })
          }
          const todayInMonth = todayDs.startsWith(`${calYear}-${String(calMonth + 1).padStart(2, '0')}`)
          let anchorSet = false
          return (
            <div dir="rtl" className="flex flex-col gap-2 -mx-2">
              {days.length === 0 && <div className="text-center text-gray-300 text-[13px] py-10">אין אירועים ב{HE_MONTHS[calMonth]}</div>}
              {days.map(day => {
                const isToday = day.ds === todayDs
                const isPast = day.ds < todayDs
                const heDay = HE_DAYS[new Date(calYear, calMonth, day.d).getDay()]
                let ref = null
                if (!anchorSet && todayInMonth && day.ds >= todayDs) { ref = agendaTodayRef; anchorSet = true }
                const present = day.cons.filter(x => x.available), absent = day.cons.filter(x => !x.available)
                return (
                  <div key={day.ds} ref={ref} className={`rounded-xl border ${isToday ? 'border-[#E0197D] bg-[#FFF5FA]' : 'border-gray-100 bg-white'} ${isPast ? 'opacity-60' : ''} scroll-mt-20`}>
                    <button onClick={() => setMobileDay(day.ds)} className="w-full flex items-center gap-3 px-3 pt-2.5 pb-1 text-right">
                      <div className={`w-10 h-10 rounded-full flex flex-col items-center justify-center shrink-0 ${isToday ? 'bg-[#E0197D] text-white' : 'bg-gray-50 text-gray-700'}`}>
                        <span className="text-[16px] font-bold leading-none">{day.d}</span>
                        <span className="text-[9px] leading-none mt-0.5 opacity-80">{heDay}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className={`text-[13px] font-semibold ${isToday ? 'text-[#E0197D]' : 'text-gray-800'}`}>{isToday ? 'היום' : `יום ${heDay}`} · {day.d} ב{HE_MONTHS[calMonth]}</div>
                        <div className="text-[11px] text-gray-400 truncate">
                          {day.evs.length ? `${day.evs.length} אירועים` : 'אין אירועים'}
                          {present.length ? ` · נמצאים ${present.length}` : ''}{absent.length ? ` · לא נמצאים ${absent.length}` : ''}
                          {day.nTasks ? ` · ${day.nTasks} משימות` : ''}
                        </div>
                      </div>
                      <i className="ti ti-chevron-left text-gray-300" style={{ fontSize: 16 }} />
                    </button>
                    {day.evs.length > 0 && (
                      <div className="flex flex-col gap-1.5 px-3 pb-3 pt-1">
                        {day.evs.map(e => {
                          const col = getTypeColors(e.type)
                          const multi = e.end_date && e.end_date > e.date
                          return (
                            <button key={e.id} onClick={() => setMobileDay(day.ds)}
                              className="w-full flex items-stretch gap-2.5 rounded-lg bg-white border border-gray-100 text-right overflow-hidden active:bg-gray-50">
                              <div className="w-1.5 shrink-0" style={{ backgroundColor: col.text }} />
                              <div className="w-12 shrink-0 py-2 text-[13px] font-semibold text-gray-700 tabular-nums">{e.time ? e.time.slice(0, 5) : (multi ? 'רב-יומי' : '—')}</div>
                              <div className="flex-1 min-w-0 py-2 pl-2">
                                <div className="text-[14px] font-medium text-gray-900 leading-snug">{e.title}</div>
                                <div className="text-[11.5px] text-gray-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                                  {e.venue && <span>{e.venue}</span>}
                                  {e.type && <span className="px-1.5 py-px rounded-full text-[10.5px]" style={{ backgroundColor: col.bg, color: col.text }}>{getTypeLabel(e.type)}</span>}
                                </div>
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    )}
                    {(day.scheds.length > 0 || day.note) && (
                      <div className="px-3 pb-3 -mt-1 flex flex-col gap-1">
                        {day.scheds.map(l => (
                          <a key={l.id} href={'/rundown/' + l.schedule_id} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-[12px] text-[#A0106A] font-medium">
                            <i className="ti ti-list-details" style={{ fontSize: 14 }} /> {scheduleTitle(l.schedule_id)}
                          </a>
                        ))}
                        {day.note && <div className="text-[12px] text-gray-500 bg-gray-50 rounded-md px-2 py-1">{day.note}</div>}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )
        })()}

        {/* Day headers */}
        <div className={`grid grid-cols-7 gap-1.5 mb-1.5 ${viewMode === 'agenda' ? 'hidden' : ''}`}>
          {HE_DAYS.map(d => (
            <div key={d} className="text-center text-[12px] text-gray-400 font-medium py-1">{d}</div>
          ))}
        </div>

        {/* Days grid — שבועות עם פסים מתפרסים */}
        <div className={`flex flex-col gap-1.5 ${viewMode === 'agenda' ? 'hidden' : ''}`}>
          {weekData.map((wd, wi) => (
            <div key={wi}>
              {viewMode === 'week' ? (
                <div className="grid grid-cols-7 gap-1.5">
                  {wd.week.map((c, ci) => {
                    const isToday = c.ds === todayDs
                    const isSelected = selectedDay === c.ds
                    const dayEvents = filteredEvents
                      .filter(e => e.date === c.ds || (e.end_date && e.end_date >= e.date && c.ds >= e.date && c.ds <= e.end_date))
                      .sort((a, b) => {
                        const ao = a.sort_order, bo = b.sort_order
                        if (ao != null && bo != null && ao !== bo) return ao - bo
                        if (ao != null && bo == null) return -1
                        if (ao == null && bo != null) return 1
                        if (a.type === 'show' && b.type !== 'show') return -1
                        if (a.type !== 'show' && b.type === 'show') return 1
                        return (a.time || '').localeCompare(b.time || '')
                      })
                    return (
                      <div key={ci} onClick={() => { if (typeof window !== 'undefined' && window.innerWidth < 768) setMobileDay(c.ds); else openDay(c.ds) }} onDragOver={ev=>{if(profile?.is_manager)ev.preventDefault()}} onDrop={ev=>{if(profile?.is_manager)moveEventToDay(c.ds)}}
                        className={`min-h-[120px] md:min-h-[420px] flex flex-col rounded-lg p-1.5 md:p-2 cursor-pointer border transition-all ${
                          isSelected ? 'border-[#E0197D] bg-[#FCE4F3]' :
                          isToday ? 'bg-[#FCE4F3] border-transparent' :
                          'border-gray-100 bg-gray-50 hover:bg-gray-100'
                        } ${c.inMonth ? '' : 'opacity-30'}`}>
                        <div className={`text-center text-[14px] md:text-[20px] font-medium mb-1.5 ${isToday || isSelected ? 'text-[#E0197D]' : 'text-gray-700'}`}>{c.d}</div>
                        {(dayLinks[c.ds] || []).map(l => (
                          <a key={l.id} href={'/rundown/' + l.schedule_id} target="_blank" rel="noopener noreferrer" onClick={ev=>ev.stopPropagation()}
                            title={scheduleTitle(l.schedule_id)}
                            className="flex items-center gap-1 text-[10px] md:text-[12px] mb-1 text-[#A0106A] hover:underline">
                            <i className="ti ti-list-details flex-shrink-0" style={{fontSize:12}}/> <span className="truncate">{scheduleTitle(l.schedule_id)}</span>
                          </a>
                        ))}
                        {dayEvents.map(e => (
                          <div key={e.id} draggable={profile?.is_manager} onDragStart={ev=>{ev.stopPropagation();ev.dataTransfer.effectAllowed='move';ev.dataTransfer.setData('text/plain',String(e.id));setDragId(e.id)}} onDragEnd={()=>{setDragId(null);setDragOverId(null)}} onDragOver={ev=>{if(profile?.is_manager){ev.preventDefault();ev.dataTransfer.dropEffect='move';setDragOverId(e.id)}}} onDrop={ev=>{if(profile?.is_manager){ev.stopPropagation();const dr=events.find(x=>x.id===dragId);if(dr&&(dr.date||'')!==c.ds){moveEventToDay(c.ds)}else{reorderEventsInDay(c.ds,e.id)}}}} className={`text-[10px] md:text-[14px] px-1.5 py-1 rounded mb-1 truncate ${profile?.is_manager?'cursor-move':''} ${dragId===e.id?'opacity-40':''} ${dragOverId===e.id&&dragId&&dragId!==e.id?'shadow-[0_-3px_0_0_#E0197D]':''}`}
                            style={{ backgroundColor: getTypeColors(e.type).bg, color: getTypeColors(e.type).text }}>
                            {e.time ? e.time.slice(0,5) + ' ' : ''}{e.title}
                          </div>
                        ))}
                        {(() => { const wp = dayConstraints(c.ds).filter(x => x.available); const wa = dayConstraints(c.ds).filter(x => !x.available); return (wp.length > 0 || wa.length > 0) ? (
                          <div className="mt-1 pt-1 border-t border-[#F3C9E2] text-[10px] md:text-[12px]">
                            {wp.length > 0 && <div style={{ color: '#085041' }}>נמצאים: {wp.map(a => a.crew_name).join(', ')}</div>}
                            {wa.length > 0 && <div style={{ color: '#C0392B' }}>לא נמצאים: {wa.map(a => a.crew_name).join(', ')}</div>}
                          </div>
                        ) : null })()}
                        {tasksForDay(c.ds).length > 0 && (
                          <div className="mt-1 flex items-center gap-1 text-[10px] md:text-[12px] font-medium" style={{ color: '#A0106A' }}>
                            <i className="ti ti-checklist" style={{ fontSize: 12 }} />{tasksForDay(c.ds).length} משימות
                          </div>
                        )}
                        <textarea value={dayNotes[c.ds] ?? ''} onClick={ev => ev.stopPropagation()} onMouseDown={ev => ev.stopPropagation()} rows={1}
                          onChange={ev => setDayNotes(prev => ({ ...prev, [c.ds]: ev.target.value }))} onBlur={ev => saveDayNote(c.ds, ev.target.value)}
                          placeholder="הערה…" className="mt-auto w-full text-[10px] md:text-[12px] px-1.5 py-1 rounded bg-white/70 border border-[#F3C9E2] outline-none focus:border-[#E0197D] text-right placeholder:text-gray-300 resize-none min-h-[24px]" />
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-7 gap-1.5">
                  {wd.week.map((c, ci) => {
                    const isToday = c.ds === todayDs
                    const isSelected = selectedDay === c.ds
                    const dayEvents = filteredEvents
                      .filter(e => e.date === c.ds || (e.end_date && e.end_date >= e.date && c.ds >= e.date && c.ds <= e.end_date))
                      .sort((a, b) => {
                        const ao = a.sort_order, bo = b.sort_order
                        if (ao != null && bo != null && ao !== bo) return ao - bo
                        if (ao != null && bo == null) return -1
                        if (ao == null && bo != null) return 1
                        if (a.type === 'show' && b.type !== 'show') return -1
                        if (a.type !== 'show' && b.type === 'show') return 1
                        return (a.time || '').localeCompare(b.time || '')
                      })
                    const dAbsent = dayConstraints(c.ds).filter(x => !x.available)
                    const dPresent = dayConstraints(c.ds).filter(x => x.available)
                    const dTasks = tasksForDay(c.ds)
                    return (
                      <div key={ci} onClick={() => { if (typeof window !== 'undefined' && window.innerWidth < 768) setMobileDay(c.ds); else openDay(c.ds) }} onDragOver={ev=>{if(profile?.is_manager)ev.preventDefault()}} onDrop={ev=>{if(profile?.is_manager)moveEventToDay(c.ds)}}
                        className={`min-h-[72px] md:min-h-[150px] flex flex-col rounded-lg p-1.5 cursor-pointer border transition-all ${
                          isSelected ? 'border-[#E0197D] bg-[#FCE4F3]' :
                          isToday ? 'bg-[#FCE4F3] border-transparent' :
                          'border-gray-100 bg-gray-50 hover:bg-gray-100'
                        } ${c.inMonth ? '' : 'opacity-30'}`}>
                        <div className={`text-center text-[12px] md:text-[14px] font-medium mb-1 ${isToday || isSelected ? 'text-[#E0197D]' : 'text-gray-700'}`}>{c.d}</div>
                        {(dayLinks[c.ds] || []).map(l => (
                          <a key={l.id} href={'/rundown/' + l.schedule_id} target="_blank" rel="noopener noreferrer" onClick={ev=>ev.stopPropagation()}
                            title={scheduleTitle(l.schedule_id)}
                            className="flex items-center gap-1 text-[10px] md:text-[12px] mb-1 text-[#A0106A] hover:underline">
                            <i className="ti ti-list-details flex-shrink-0" style={{fontSize:12}}/> <span className="truncate">{scheduleTitle(l.schedule_id)}</span>
                          </a>
                        ))}
                        <div className="flex flex-wrap gap-0.5 md:hidden justify-center">
                          {dayEvents.slice(0, 4).map(e => (
                            <span key={e.id} className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: getTypeColors(e.type).dot }}/>
                          ))}
                        </div>
                        {dayEvents.slice(0, 4).map(e => (
                          <div key={e.id} draggable={profile?.is_manager} onDragStart={ev=>{ev.stopPropagation();ev.dataTransfer.effectAllowed='move';ev.dataTransfer.setData('text/plain',String(e.id));setDragId(e.id)}} onDragEnd={()=>{setDragId(null);setDragOverId(null)}} onDragOver={ev=>{if(profile?.is_manager){ev.preventDefault();ev.dataTransfer.dropEffect='move';setDragOverId(e.id)}}} onDrop={ev=>{if(profile?.is_manager){ev.stopPropagation();const dr=events.find(x=>x.id===dragId);if(dr&&(dr.date||'')!==c.ds){moveEventToDay(c.ds)}else{reorderEventsInDay(c.ds,e.id)}}}} className={`hidden md:block text-[12px] px-1 py-0.5 rounded mb-0.5 truncate ${profile?.is_manager?'cursor-move':''} ${dragId===e.id?'opacity-40':''} ${dragOverId===e.id&&dragId&&dragId!==e.id?'shadow-[0_-3px_0_0_#E0197D]':''}`}
                            style={{ backgroundColor: getTypeColors(e.type).bg, color: getTypeColors(e.type).text }}>
                            {e.time ? e.time.slice(0,5) + ' ' : ''}{e.title}
                          </div>
                        ))}
                        {dayEvents.length > 4 && (
                          <div className="hidden md:block text-[9px] text-gray-400 text-center">+{dayEvents.length - 4}</div>
                        )}
                        {(dPresent.length > 0 || dAbsent.length > 0) && (
                          <div className="mt-0.5 pt-0.5 border-t border-[#F3C9E2]">
                            {dPresent.length > 0 && (<>
                              <div className="md:hidden flex items-center justify-center gap-0.5"><span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: '#085041' }}/><span className="text-[9px]" style={{ color: '#085041' }}>{dPresent.length}</span></div>
                              <div className="hidden md:block text-[10px] truncate" style={{ color: '#085041' }} title={dPresent.map(a => a.crew_name).join(', ')}>נמצאים: {dPresent.map(a => a.crew_name).join(', ')}</div>
                            </>)}
                            {dAbsent.length > 0 && (<>
                              <div className="md:hidden flex items-center justify-center gap-0.5"><span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: '#C0392B' }}/><span className="text-[9px]" style={{ color: '#C0392B' }}>{dAbsent.length}</span></div>
                              <div className="hidden md:block text-[10px] truncate" style={{ color: '#C0392B' }} title={dAbsent.map(a => a.crew_name).join(', ')}>לא נמצאים: {dAbsent.map(a => a.crew_name).join(', ')}</div>
                            </>)}
                          </div>
                        )}
                        {dTasks.length > 0 && (
                          <div className="mt-0.5 flex items-center justify-center md:justify-start gap-1 text-[9px] md:text-[10px] font-medium" style={{ color: '#A0106A' }}>
                            <i className="ti ti-checklist" style={{ fontSize: 11 }} />{dTasks.length} משימות
                          </div>
                        )}
                        <textarea value={dayNotes[c.ds] ?? ''} onClick={ev => ev.stopPropagation()} onMouseDown={ev => ev.stopPropagation()} rows={1}
                          onChange={ev => setDayNotes(prev => ({ ...prev, [c.ds]: ev.target.value }))} onBlur={ev => saveDayNote(c.ds, ev.target.value)}
                          placeholder="הערה…" className="mt-auto w-full text-[9px] md:text-[11px] px-1 py-0.5 rounded bg-white/70 border border-[#F3C9E2] outline-none focus:border-[#E0197D] text-right placeholder:text-gray-300 resize-none min-h-[20px]" />
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Selected day panel */}
      {selectedDay && (
        <div ref={detailRef} className="bg-white border border-gray-100 rounded-xl p-4">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <button onClick={closeDay}
                className="flex items-center gap-1 text-[13px] text-gray-600 hover:text-[#E0197D] border border-gray-200 hover:border-[#E0197D] rounded-lg px-3 py-1.5 transition-colors">
                <i className="ti ti-arrow-right" style={{fontSize:15}}/>
                חזרה ליומן
              </button>
              <div className="flex items-center gap-1">
                <button onClick={()=>shiftSelectedDay(-1)} title="יום קודם" className="text-gray-400 hover:text-[#E0197D] p-1 rounded-lg hover:bg-gray-50">
                  <i className="ti ti-chevron-right" style={{fontSize:20}}/>
                </button>
                <span className="text-[16px] font-semibold text-gray-900 text-center min-w-[70px]">
                  {HE_DAYS[new Date(parseInt(selectedDay.split('-')[0]), parseInt(selectedDay.split('-')[1])-1, parseInt(selectedDay.split('-')[2])).getDay()]} · {parseInt(selectedDay.split('-')[2])} {HE_MONTHS[parseInt(selectedDay.split('-')[1])-1]}
                </span>
                <button onClick={()=>shiftSelectedDay(1)} title="יום הבא" className="text-gray-400 hover:text-[#E0197D] p-1 rounded-lg hover:bg-gray-50">
                  <i className="ti ti-chevron-left" style={{fontSize:20}}/>
                </button>
              </div>
            </div>
            {profile?.is_manager && (
              <button
                onClick={() => router.push(`/dashboard/events?date=${selectedDay}`)}
                className="text-xs bg-[#E0197D] text-white px-3 py-1.5 rounded-lg flex items-center gap-1"
              >
                <i className="ti ti-plus" /> הוסף אירוע
              </button>
            )}
          </div>

          <div className="mb-4">
            <label className="text-[12px] text-gray-500 mb-1 flex items-center gap-1"><i className="ti ti-note" style={{ fontSize: 14 }} /> הערת יום</label>
            <textarea value={dayNotes[selectedDay] ?? ''} onChange={ev => setDayNotes(prev => ({ ...prev, [selectedDay]: ev.target.value }))} onBlur={ev => saveDayNote(selectedDay, ev.target.value)}
              placeholder="הערה חופשית ליום זה…" rows={2}
              className="w-full text-[14px] px-3 py-2 border border-[#F3C9E2] rounded-lg bg-[#FFF8FC] outline-none focus:border-[#E0197D] text-right resize-y" />
          </div>
          {/* לוזים ליום — קישור לכמה לוזים; פתיחה לכולם, עריכה למנהלים */}
          {(daySched(selectedDay).length > 0 || profile?.is_manager) && (
            <div className="mb-4">
              {daySched(selectedDay).map(l => (
                <div key={l.id} className="flex items-center gap-2 mb-2">
                  <a href={'/rundown/' + l.schedule_id} target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[13px] text-white bg-[#A0106A] hover:bg-[#7c0c52] px-3 py-1.5 rounded-lg">
                    <i className="ti ti-list-details" style={{fontSize:15}}/> {scheduleTitle(l.schedule_id)} <i className="ti ti-external-link" style={{fontSize:13}}/>
                  </a>
                  {profile?.is_manager && (
                    <button onClick={()=>removeDaySchedule(l.id)} disabled={linkSaving} title="הסר קישור"
                      className="text-gray-400 hover:text-red-500 p-1.5">
                      <i className="ti ti-trash" style={{fontSize:15}}/>
                    </button>
                  )}
                </div>
              ))}
              {profile?.is_manager && (
                <div>
                  <button onClick={()=>setPickerOpen(o=>!o)}
                    className="text-[13px] px-3 py-1.5 rounded-lg border border-gray-200 hover:border-[#E0197D] text-gray-600 hover:text-[#E0197D] flex items-center gap-1">
                    <i className="ti ti-plus" style={{fontSize:14}}/> קשר לוז{daySched(selectedDay).length ? ' נוסף' : ' ליום זה'}
                  </button>
                  {pickerOpen && (
                    <div className="mt-2 bg-white border border-gray-200 rounded-xl p-2 max-w-md">
                      <input value={pickerSearch} onChange={e=>setPickerSearch(e.target.value)}
                        placeholder="חיפוש לוז..."
                        className="w-full text-[13px] px-3 py-1.5 border border-gray-200 rounded-lg bg-gray-50 outline-none focus:border-[#E0197D] text-right mb-2" />
                      <div className="max-h-56 overflow-y-auto space-y-0.5">
                        {schedules
                          .filter(s => { const q = pickerSearch.trim().toLowerCase(); return !q || (s.title||'').toLowerCase().includes(q) || (s.venue||'').toLowerCase().includes(q) })
                          .map(s => {
                            const linked = daySched(selectedDay).some(l => l.schedule_id === s.id)
                            return (
                              <button key={s.id} onClick={()=>{ if(!linked) addDaySchedule(s.id) }} disabled={linked}
                                className={`w-full text-right px-3 py-2 rounded-lg text-[13px] flex items-center justify-between gap-2 ${linked ? 'text-gray-300 cursor-default' : 'text-gray-700 hover:bg-[#FCE4F3]'}`}>
                                <span className="truncate flex items-center gap-1">{linked && <i className="ti ti-check" style={{fontSize:13}}/>}{s.title}</span>
                                {s.venue && <span className="text-[11px] text-gray-400 flex-shrink-0">{s.venue}</span>}
                              </button>
                            )
                          })}
                        {schedules.length === 0 && <div className="text-center text-[12px] text-gray-400 py-3">אין לוזים</div>}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          {selectedEvents.length === 0 ? (
            <p className="text-[13px] text-gray-400 text-center py-4">אין אירועים ביום זה</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {selectedEvents.map(e => (
                <div key={e.id} draggable={profile?.is_manager} onDragStart={ev=>{ev.dataTransfer.effectAllowed='move';ev.dataTransfer.setData('text/plain',String(e.id));setDragId(e.id)}} onDragEnd={()=>{setDragId(null);setDragOverId(null)}} onDragOver={ev=>{if(profile?.is_manager){ev.preventDefault();ev.dataTransfer.dropEffect='move';setDragOverId(e.id)}}} onDrop={()=>{if(profile?.is_manager)reorderDayEvents(e.id)}} className={`flex items-start gap-3 p-3 rounded-lg border-r-2 border-[#E0197D] flex-row-reverse transition-all duration-300 ${profile?.is_manager?'cursor-move':''} ${dragId===e.id?'opacity-40':''} ${dragOverId===e.id&&dragId&&dragId!==e.id?'shadow-[0_-3px_0_0_#E0197D]':''} ${flashEv && (e.title||'').trim()===flashEv ? 'bg-[#FCE4F3] ring-2 ring-[#E0197D] shadow-md' : 'bg-gray-50'}`}>
                  {profile?.is_manager && (
                    <button onClick={async()=>{if(!window.confirm('למחוק את "'+e.title+'"?'))return;await supabase.from('events').delete().eq('id',e.id);if(e.date&&e.title)await supabase.from('crew_constraints').delete().eq('date',e.date).eq('notes',e.title).eq('available',true).is('crew_member_id',null);gAutoRemove(e.id);setEvents(prev=>prev.filter(ev=>ev.id!==e.id))}}
                      className="text-gray-300 hover:text-red-500 p-1 flex-shrink-0">
                      <i className="ti ti-trash" style={{fontSize:13}}/>
                    </button>
                  )}
                  {profile?.is_manager && (
                    <button onClick={() => { setEditingEvent(e.id); setEditForm({ title:e.title, date:e.date, end_date:e.end_date||'', time:e.time||'', type:e.type||'show', venue:e.venue||'', description:e.description||'' }) }}
                      className="text-gray-300 hover:text-[#E0197D] p-1 flex-shrink-0">
                      <i className="ti ti-pencil" style={{fontSize:13}}/>
                    </button>
                  )}
                  {profile?.is_manager && (
                    <button onClick={() => addToInquiries(e)} disabled={inqBusy === e.id}
                      className={`p-1 flex-shrink-0 ${inInq(e) ? 'text-[#E0197D]' : 'text-gray-300 hover:text-[#E0197D]'}`}
                      title={inInq(e) ? 'נמצא בהפקה טכנית — פתח' : 'הוסף להפקה טכנית'}>
                      <i className={`ti ${inInq(e) ? 'ti-clipboard-check' : 'ti-clipboard-plus'}`} style={{fontSize:13}}/>
                    </button>
                  )}
                  {gConn && gConn.connected && (
                    <button onClick={() => toggleGoogle(e)} disabled={gBusy === e.id}
                      className={`flex-shrink-0 w-6 h-6 flex items-center justify-center rounded font-bold text-[13px] leading-none ${savedGoogle.has(e.id) ? 'bg-[#E0197D] text-white' : 'text-gray-300 hover:text-[#E0197D] border border-gray-200'} ${gBusy === e.id ? 'opacity-50' : ''}`}
                      title={savedGoogle.has(e.id) ? 'מסונכרן ליומן גוגל — לחץ להסרה' : 'שמור ליומן גוגל'}>
                      G
                    </button>
                  )}
                  <div className="flex-1">
                    <div className="text-[13px] font-medium text-right">{e.title}</div>
                    {e.description && <div className="text-[12px] text-gray-500 text-right mt-0.5">{e.description}</div>}
                    <div className="flex gap-2 justify-end mt-1 flex-wrap">
                      {e.type === SKETCH_TYPE && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full border border-dashed border-gray-300 text-gray-400 flex items-center gap-1"
                          title="סקיצה — גלוי למנהלים בלבד">
                          <i className="ti ti-eye-off" style={{ fontSize: 11 }} /> מוסתר מהצוות
                        </span>
                      )}
                      <span className="text-[11px] px-2 py-0.5 rounded-full" style={{ backgroundColor: getTypeColors(e.type).bg, color: getTypeColors(e.type).text }}>
                        {getTypeLabel(e.type)}
                      </span>
                      {e.venue && e.venue !== 'אירועים מקבילים' && <span className="text-[11px] text-gray-400">{e.venue}</span>}
                    </div>
                    {e.crew_notes && (
                      <div className="mt-2 pt-2 border-t border-gray-200/70 flex items-start gap-1.5 justify-end">
                        <span className="text-[11px] text-[#A0106A] text-right leading-relaxed whitespace-pre-wrap">
                          {e.crew_notes}
                        </span>
                        <i className="ti ti-users text-[#A0106A] flex-shrink-0" style={{fontSize:13, marginTop:4}} />
                      </div>
                    )}
                  </div>
                  <div className="text-[12px] text-gray-400 whitespace-nowrap mt-0.5 font-mono">{e.time?.slice(0,5)}</div>
                </div>
              ))}
            </div>
          )}
          {/* משימות ליום זה — קפיצה למסך המשימות מסונן */}
          {tasksForDay(selectedDay).length > 0 && (
            <div className="mt-4 pt-4 border-t border-gray-100">
              <button onClick={() => router.push(`/dashboard/tasks?date=${selectedDay}`)}
                className="w-full flex items-center justify-center gap-2 text-[13px] py-2.5 rounded-lg border transition-colors"
                style={{ backgroundColor: '#FCF2F8', borderColor: '#F3C9E2', color: '#A0106A' }}>
                <i className="ti ti-checklist" style={{ fontSize: 15 }} /> צפייה במשימות ({tasksForDay(selectedDay).length})
              </button>
            </div>
          )}
          {/* זמינות צוות — אילוצים ליום זה */}
          <div className="mt-4 pt-4 border-t border-gray-100">
            <div className="text-[13px] font-semibold text-gray-800 text-right mb-2">זמינות צוות</div>
            {(() => {
              const dc = dayConstraints(selectedDay)
              const absent = dc.filter(x => !x.available)
              const present = dc.filter(x => x.available)
              return (
                <div className="flex flex-col gap-1.5 mb-3">
                  {dc.length === 0 && <p className="text-[12px] text-gray-400 text-right">אין אילוצים ליום זה</p>}
                  {present.length > 0 && (
                    <div className="flex items-start justify-between gap-2 px-3 py-2 rounded-lg" style={{ backgroundColor: '#E7F3EE' }}>
                      <div className="flex flex-wrap items-center gap-x-1 gap-y-1 justify-end flex-1 text-right">
                        <span className="text-[12.5px] font-semibold" style={{ color: '#085041' }}>נמצאים:</span>
                        {present.map((c, i) => (
                          <span key={c.id} className="inline-flex items-center gap-1 text-[12.5px]" style={{ color: '#085041' }}>
                            <span className="font-medium">{c.crew_name}</span>{c.notes ? ' (' + c.notes + ')' : ''}{i < present.length - 1 ? ',' : ''}
                            {profile?.is_manager && <button onClick={() => toggleConstraint(c)} title="שנה ל׳לא נמצא׳" className="text-gray-300 hover:text-[#C0392B]"><i className="ti ti-refresh" style={{fontSize:12}}/></button>}
                            {profile?.is_manager && <button onClick={() => deleteConstraint(c)} title="מחק" className="text-gray-300 hover:text-red-500"><i className="ti ti-x" style={{fontSize:12}}/></button>}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {absent.length > 0 && (
                    <div className="flex items-start justify-between gap-2 px-3 py-2 rounded-lg" style={{ backgroundColor: '#FBEAEA' }}>
                      <div className="flex flex-wrap items-center gap-x-1 gap-y-1 justify-end flex-1 text-right">
                        <span className="text-[12.5px] font-semibold" style={{ color: '#C0392B' }}>לא נמצאים:</span>
                        {absent.map((c, i) => (
                          <span key={c.id} className="inline-flex items-center gap-1 text-[12.5px]" style={{ color: '#C0392B' }}>
                            <span className="font-medium">{c.crew_name}</span>{c.notes ? ' (' + c.notes + ')' : ''}{i < absent.length - 1 ? ',' : ''}
                            {profile?.is_manager && <button onClick={() => toggleConstraint(c)} title="שנה ל׳נמצא׳" className="text-gray-300 hover:text-[#085041]"><i className="ti ti-refresh" style={{fontSize:12}}/></button>}
                            {profile?.is_manager && <button onClick={() => deleteConstraint(c)} title="מחק" className="text-gray-300 hover:text-red-500"><i className="ti ti-x" style={{fontSize:12}}/></button>}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )
            })()}
            {profile?.is_manager && (
            <div className="rounded-lg border border-black bg-gray-100 overflow-hidden">
              <button onClick={() => setConFormOpen(o => !o)} className="w-full flex items-center justify-between px-3 py-2 hover:bg-gray-200 transition">
                <i className={`ti ti-chevron-${conFormOpen ? 'up' : 'down'} text-gray-500`} style={{ fontSize: 16 }} />
                <span className="text-[13px] font-semibold text-gray-800 flex items-center gap-1.5"><i className="ti ti-user-plus" style={{ fontSize: 14 }} /> הוספת אילוץ צוות</span>
              </button>
              {conFormOpen && (
              <div className="flex flex-col gap-2 p-3 pt-0">
              <div className="relative">
                <input value={conForm.crew_name} onChange={e => { setConForm(f => ({ ...f, crew_name: e.target.value })); setConCrewOpen(true) }} onFocus={() => setConCrewOpen(true)} onBlur={() => setTimeout(() => setConCrewOpen(false), 150)}
                  placeholder="שם איש צוות" className="w-full text-[13px] px-3 py-2 border border-gray-200 rounded-lg bg-white outline-none focus:border-[#E0197D] text-right" />
                {conCrewOpen && crewNames.filter(n => !conForm.crew_name || n.includes(conForm.crew_name)).length > 0 && (
                  <div className="absolute z-10 right-0 left-0 mt-1 bg-white border border-gray-200 rounded-lg shadow max-h-40 overflow-y-auto">
                    {crewNames.filter(n => !conForm.crew_name || n.includes(conForm.crew_name)).map(n => (
                      <div key={n} onMouseDown={() => { setConForm(f => ({ ...f, crew_name: n })); setConCrewOpen(false) }} className="px-3 py-1.5 text-[13px] text-right hover:bg-[#FCE4F3] cursor-pointer">{n}</div>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex rounded-lg overflow-hidden border border-gray-200">
                <button type="button" onClick={() => setConForm(f => ({ ...f, available: false }))} className={`flex-1 text-[13px] py-2 ${!conForm.available ? 'bg-red-100 text-red-900' : 'bg-white text-gray-500'}`}>לא נמצא</button>
                <button type="button" onClick={() => setConForm(f => ({ ...f, available: true }))} className={`flex-1 text-[13px] py-2 ${conForm.available ? 'bg-green-100 text-green-900' : 'bg-white text-gray-500'}`}>נמצא</button>
              </div>
              <input value={conForm.notes} onChange={e => setConForm(f => ({ ...f, notes: e.target.value }))} placeholder="הערה (אופציונלי)" className="text-[13px] px-3 py-2 border border-gray-200 rounded-lg bg-white outline-none focus:border-[#E0197D] text-right" />
              <button onClick={() => addConstraint(selectedDay)} disabled={conBusy || !conForm.crew_name.trim()} className="text-[13px] bg-[#E0197D] text-white py-2 rounded-lg hover:bg-[#A0106A] disabled:opacity-40">הוסף אילוץ</button>
              </div>
              )}
            </div>
            )}
          </div>
        </div>
      )}
      {editingEvent && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => setEditingEvent(null)}>
          <div className="bg-white rounded-2xl p-5 w-full max-w-md shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <button onClick={() => setEditingEvent(null)} className="text-gray-400 hover:text-gray-600"><i className="ti ti-x" style={{fontSize:16}}/></button>
              <span className="text-[14px] font-semibold text-gray-800">עריכת אירוע</span>
            </div>
            <div className="flex flex-col gap-3">
              <input value={editForm.title||''} onChange={e=>setEditForm(p=>({...p,title:e.target.value}))}
                placeholder="שם האירוע" className="text-sm px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 outline-none focus:border-[#E0197D] text-right"/>
              <div className="grid grid-cols-2 gap-2">
                <input type="date" value={editForm.date||''} onChange={e=>setEditForm(p=>({...p,date:e.target.value}))}
                  className="text-sm px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 outline-none focus:border-[#E0197D]"/>
                <input type="date" value={editForm.end_date||''} onChange={e=>setEditForm(p=>({...p,end_date:e.target.value}))}
                  placeholder="תאריך סיום" className="text-sm px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 outline-none focus:border-[#E0197D]"/>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input type="time" value={editForm.time||''} onChange={e=>setEditForm(p=>({...p,time:e.target.value}))}
                  className="text-sm px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 outline-none focus:border-[#E0197D]"/>
                <select value={editForm.type||'show'} onChange={e=>setEditForm(p=>({...p,type:e.target.value}))}
                  className="text-sm px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 outline-none focus:border-[#E0197D]">
                  {eventTypes.map(t=>(
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>
              <select value={editForm.venue||''} onChange={e=>setEditForm(p=>({...p,venue:e.target.value}))}
                className="text-sm px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 outline-none focus:border-[#E0197D] text-right">
                <option value="">בחר אולם</option>
                {venues.map(v=><option key={v} value={v}>{v}</option>)}
              </select>
              <textarea value={editForm.description||''} onChange={e=>setEditForm(p=>({...p,description:e.target.value}))}
                placeholder="תיאור" rows={2}
                className="text-sm px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 outline-none focus:border-[#E0197D] text-right resize-none"/>
            </div>
            <div className="flex gap-2 mt-4">
              <button onClick={saveEventEdit} disabled={savingEdit || !editForm.title?.trim()}
                className="flex-1 bg-[#E0197D] text-white text-sm py-2 rounded-lg hover:bg-[#A0106A] disabled:opacity-50">
                {savingEdit ? 'שומר...' : 'שמור'}
              </button>
              <button onClick={() => setEditingEvent(null)} className="px-4 py-2 border border-gray-200 rounded-lg text-sm text-gray-500">ביטול</button>
            </div>
          </div>
        </div>
      )}
      {/* mobile-only day info popup */}
      {mobileDay && (() => {
        const ds = mobileDay
        const evs = filteredEvents
          .filter(e => e.date === ds || (e.end_date && e.end_date >= e.date && ds >= e.date && ds <= e.end_date))
          .sort((a, b) => (a.time || '').localeCompare(b.time || ''))
        const present = dayConstraints(ds).filter(x => x.available)
        const absent = dayConstraints(ds).filter(x => !x.available)
        const scheds = dayLinks[ds] || []
        const nTasks = tasksForDay(ds).length
        const [yy, mm, dd] = ds.split('-')
        const heDay = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'][new Date(+yy, +mm - 1, +dd).getDay()]
        return (
          <div className="md:hidden fixed inset-0 z-[70] flex items-center justify-center px-4" style={{ background: 'rgba(0,0,0,0.45)' }} onClick={() => setMobileDay(null)}>
            <div className="bg-white rounded-2xl w-full max-w-sm max-h-[85vh] flex flex-col shadow-2xl" dir="rtl" onClick={e => e.stopPropagation()}
              onTouchStart={e => { swipeX.current = e.touches[0].clientX }}
              onTouchEnd={e => { if (swipeX.current == null) return; const dx = e.changedTouches[0].clientX - swipeX.current; swipeX.current = null; if (Math.abs(dx) > 50) setMobileDay(shiftDs(ds, dx < 0 ? -1 : 1)) }}>
              <div className="flex items-center justify-between px-4 py-3 border-b border-[#F5D3E7]">
                <button onClick={() => setMobileDay(null)} className="text-gray-400 hover:text-gray-600"><i className="ti ti-x" style={{ fontSize: 20 }} /></button>
                <div className="text-[15px] font-semibold text-gray-900">יום {heDay} · {dd}/{mm}/{yy}</div>
              </div>
              <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
                <div>
                  <div className="text-[12px] font-semibold text-gray-500 mb-1.5">אירועים</div>
                  {evs.length === 0 ? <div className="text-[13px] text-gray-300">אין אירועים</div> : (
                    <div className="flex flex-col gap-1.5">
                      {evs.map(e => (
                        <div key={e.id} className="rounded-lg px-3 py-2 text-[13px]" style={{ backgroundColor: getTypeColors(e.type).bg, color: getTypeColors(e.type).text }}>
                          <span className="font-semibold">{e.time ? e.time.slice(0, 5) + ' · ' : ''}{e.title}</span>
                          {e.venue ? <span className="opacity-80"> · {e.venue}</span> : null}
                          {e.type ? <span className="opacity-60"> · {getTypeLabel(e.type)}</span> : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                {(present.length > 0 || absent.length > 0) && (
                  <div>
                    <div className="text-[12px] font-semibold text-gray-500 mb-1.5">זמינות צוות</div>
                    {present.length > 0 && <div className="text-[13px] mb-0.5" style={{ color: '#085041' }}><b>נמצאים:</b> {present.map(a => a.crew_name).join(', ')}</div>}
                    {absent.length > 0 && <div className="text-[13px]" style={{ color: '#C0392B' }}><b>לא נמצאים:</b> {absent.map(a => a.crew_name).join(', ')}</div>}
                  </div>
                )}
                {(scheds.length > 0 || nTasks > 0) && (
                  <div className="flex flex-col gap-1.5 pt-1 border-t border-[#F3C9E2]">
                    {scheds.map(l => (
                      <a key={l.id} href={'/rundown/' + l.schedule_id} target="_blank" rel="noopener noreferrer"
                        className="flex items-center gap-2 text-[13px] text-[#A0106A] font-medium">
                        <i className="ti ti-list-details" style={{ fontSize: 15 }} /> {scheduleTitle(l.schedule_id)}
                      </a>
                    ))}
                    {nTasks > 0 && (
                      <a href={'/dashboard/tasks'} className="flex items-center gap-2 text-[13px] text-[#A0106A] font-medium">
                        <i className="ti ti-checklist" style={{ fontSize: 15 }} /> {nTasks} משימות
                      </a>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )
      })()}
    </div>
  )
}
