// HAZIRA-MCP-SERVER-V1
// שרת MCP של הזירה — מאפשר ל-Claude (מחבר מותאם אישית) לשאול שאלות על הנתונים.
// קריאה בלבד. הזדהות: Authorization: Bearer <HAZIRA_MCP_KEY>.
import { createMcpHandler } from 'mcp-handler'
import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const APP_URL = 'https://hazira-app.vercel.app'

function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  return createClient(url, key, { auth: { persistSession: false } })
}

// ---------- עזרים ----------
const HE_DAYS = ['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת']
const nn = s => (s || '').normalize('NFC').replace(/[‎‏‪-‮​-‍﻿]/g, '').trim().replace(/\s+/g, ' ')
const lc = s => nn(s).toLowerCase()

function todayIL() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const g = t => p.find(x => x.type === t).value
  return `${g('year')}-${g('month')}-${g('day')}`
}
function addDays(ds, n) {
  const [y, m, d] = ds.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + n))
  return dt.toISOString().slice(0, 10)
}
function fmt(ds) {
  if (!ds) return ''
  const [y, m, d] = ds.split('-').map(Number)
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return `יום ${HE_DAYS[dow]} ${d}.${m}.${y}`
}

const STATUS_LABEL = { white: 'לא נבדק', green: 'מוכן לבדיקה', teal: 'נשלח, ממתין לתשובה', yellow: 'אישר', red: 'לא יכול' }

const BOARDS = [
  { id: 'japan', label: 'יפן', table: 'japan_rows', cells: { 1:'1',2:'2',3:'3',4:'4',5:'5',6:'6',7:'7',8:'8',9:'9' } },
  { id: 'aya',   label: 'איה', table: 'aya_rows',   cells: { 1:'A',2:'B',3:'C',4:'D',5:'E',6:'F',7:'G',8:'H' } },
  { id: 'napa',  label: 'נאפה', table: 'napa_rows', cells: { 1:'J',2:'K',3:'L',4:'M',5:'N',6:'O',7:'P',8:'מעל הנאפה' } },
]

function text(s) { return { content: [{ type: 'text', text: s }] } }

// טוען אירועי הפקה בטווח תאריכים עם הצוות שלהם
async function loadProduction(sb, from, to) {
  let q = sb.from('production_events').select('id, event_name, date, venue, type').is('deleted_at', null).order('date')
  if (from) q = q.gte('date', from)
  if (to) q = q.lte('date', to)
  const { data: evs, error } = await q
  if (error) throw new Error(error.message)
  const ids = (evs || []).map(e => e.id)
  const people = []
  for (let i = 0; i < ids.length; i += 25) {
    const { data: chunk, error: pe } = await sb.from('production_people').select('production_event_id, slot, name, status, note').in('production_event_id', ids.slice(i, i + 25))
    if (pe) throw new Error(pe.message)
    people.push(...(chunk || []))
  }
  const byEv = {}
  people.forEach(p => { if (nn(p.name)) (byEv[p.production_event_id] ||= []).push(p) })
  return (evs || []).map(e => ({ ...e, people: (byEv[e.id] || []).sort((a, b) => a.slot - b.slot) }))
}

function crewLines(people) {
  if (!people.length) return '  (אין צוות משובץ)'
  return people.map(p => `  • ${nn(p.name)} — ${STATUS_LABEL[p.status] || p.status || 'לא נבדק'}${p.note ? ` (${p.note})` : ''}`).join('\n')
}

// ---------- השרת ----------
const handler = createMcpHandler((server) => {

  server.registerTool('search', {
    title: 'חיפוש כללי בהזירה',
    description: 'חיפוש טקסט חופשי בכל הנתונים: אירועים, אנשי צוות, ציוד, אחסון, הארונות (יפן/איה/נאפה) ומשימות. טוב לשאלות "איפה X?" או "יש לנו Y?".',
    inputSchema: z.object({ query: z.string().min(1).describe('מילה או ביטוי לחיפוש (עברית או אנגלית)') }),
  }, async ({ query }) => {
    const sb = db()
    const q = lc(query)
    const like = `%${nn(query)}%`
    const [ev, crew, eq, st, tk] = await Promise.all([
      sb.from('events').select('title,date,time,venue,type').ilike('title', like).order('date').limit(20),
      sb.from('crew_members').select('full_name,role,dept,phone').eq('active', true).or(`full_name.ilike.${like},role.ilike.${like},dept.ilike.${like}`).limit(20),
      sb.from('equipment_items').select('name,units,location').ilike('name', like).limit(20),
      sb.from('storage_items').select('name,location,notes').or(`name.ilike.${like},location.ilike.${like},notes.ilike.${like}`).limit(20),
      sb.from('tasks').select('title,priority,done,dept').ilike('title', like).limit(20),
    ])
    const boardHits = []
    for (const b of BOARDS) {
      const { data } = await sb.from(b.table).select('cell,content').ilike('content', like).limit(30)
      ;(data || []).forEach(r => boardHits.push(`  • ${r.content} — ארון ${b.label}, תא ${b.cells[r.cell] || r.cell}`))
    }
    const out = []
    if (ev.data?.length) out.push('אירועים ביומן:\n' + ev.data.map(e => `  • ${e.title} — ${fmt(e.date)}${e.time ? ' ' + e.time : ''}${e.venue ? ' · ' + e.venue : ''}`).join('\n'))
    if (crew.data?.length) out.push('אנשי צוות:\n' + crew.data.map(c => `  • ${c.full_name}${c.role ? ' — ' + c.role : ''}${c.dept ? ' (' + c.dept + ')' : ''}${c.phone ? ' · ' + c.phone : ''}`).join('\n'))
    if (eq.data?.length) out.push('ציוד:\n' + eq.data.map(e => `  • ${e.name}${e.units ? ' ×' + e.units : ''}${e.location ? ' — ' + e.location : ''}`).join('\n'))
    if (st.data?.length) out.push('אחסון:\n' + st.data.map(s => `  • ${s.name}${s.location ? ' — ' + s.location : ''}${s.notes ? ' (' + s.notes + ')' : ''}`).join('\n'))
    if (boardHits.length) out.push('ארונות:\n' + boardHits.join('\n'))
    if (tk.data?.length) out.push('משימות:\n' + tk.data.map(t => `  • ${t.done ? '✓ ' : ''}${t.title}${t.dept ? ' (' + t.dept + ')' : ''}`).join('\n'))
    return text(out.length ? out.join('\n\n') : `לא נמצא כלום עבור "${query}".`)
  })

  server.registerTool('upcoming_events', {
    title: 'אירועים קרובים עם הצוות שלהם',
    description: 'רשימת אירועים מהיומן בטווח תאריכים (ברירת מחדל: 7 הימים הקרובים), כולל הצוות המשובץ בהפקה הטכנית וסטטוס האישור של כל אחד.',
    inputSchema: z.object({
      from: z.string().optional().describe('תאריך התחלה YYYY-MM-DD (ברירת מחדל: היום)'),
      to: z.string().optional().describe('תאריך סיום YYYY-MM-DD (ברירת מחדל: from + 7 ימים)'),
    }),
  }, async ({ from, to }) => {
    const sb = db()
    const f = from || todayIL()
    const t = to || addDays(f, 7)
    const { data: evs, error } = await sb.from('events').select('title,date,time,venue,type,depts').gte('date', f).lte('date', t).order('date').order('time')
    if (error) return text('שגיאה: ' + error.message)
    const prod = await loadProduction(sb, f, t)
    const lines = (evs || []).map(e => {
      const p = prod.find(x => lc(x.event_name) === lc(e.title) && x.date === e.date)
      const crew = p ? crewLines(p.people) : '  (לא קיים בהפקה הטכנית)'
      return `${e.title} — ${fmt(e.date)}${e.time ? ' ' + e.time : ''}${e.venue ? ' · ' + e.venue : ''}${e.type ? ' · ' + e.type : ''}\n${crew}`
    })
    return text(lines.length ? `אירועים ${fmt(f)} עד ${fmt(t)}:\n\n` + lines.join('\n\n') : `אין אירועים ביומן בין ${fmt(f)} ל-${fmt(t)}.`)
  })

  server.registerTool('event_crew', {
    title: 'צוות של אירוע',
    description: 'הצוות המשובץ לאירוע מסוים בהפקה הטכנית, עם סטטוס אישור לכל אדם. מחפש לפי שם האירוע (חלקי) ואופציונלית תאריך.',
    inputSchema: z.object({
      name: z.string().min(1).describe('שם האירוע או חלק ממנו'),
      date: z.string().optional().describe('תאריך YYYY-MM-DD לצמצום, אם יש כמה מופעים'),
    }),
  }, async ({ name, date }) => {
    const sb = db()
    let q = sb.from('production_events').select('id, event_name, date, venue, type').is('deleted_at', null).ilike('event_name', `%${nn(name)}%`).order('date')
    if (date) q = q.eq('date', date)
    const { data: evs, error } = await q.limit(10)
    if (error) return text('שגיאה: ' + error.message)
    if (!evs?.length) return text(`לא נמצא אירוע בהפקה הטכנית בשם "${name}"${date ? ' בתאריך ' + fmt(date) : ''}.`)
    const ids = evs.map(e => e.id)
    const { data: people } = await sb.from('production_people').select('production_event_id, slot, name, status, note').in('production_event_id', ids)
    const out = evs.map(e => {
      const ps = (people || []).filter(p => p.production_event_id === e.id && nn(p.name)).sort((a, b) => a.slot - b.slot)
      const ok = ps.filter(p => p.status === 'yellow').length
      return `${e.event_name} — ${fmt(e.date)}${e.venue ? ' · ' + e.venue : ''}\n${crewLines(ps)}\n  סיכום: ${ok} מתוך ${ps.length} אישרו.`
    })
    return text(out.join('\n\n'))
  })

  server.registerTool('pending_confirmations', {
    title: 'מי עוד לא אישר',
    description: 'כל אנשי הצוות שעדיין לא אישרו (או סירבו) לאירועים בטווח תאריכים, מקובצים לפי אירוע. כולל לינק הבדיקה האישי אם קיים.',
    inputSchema: z.object({
      from: z.string().optional().describe('תאריך התחלה YYYY-MM-DD (ברירת מחדל: היום)'),
      to: z.string().optional().describe('תאריך סיום YYYY-MM-DD (ברירת מחדל: from + 30 ימים)'),
    }),
  }, async ({ from, to }) => {
    const sb = db()
    const f = from || todayIL()
    const t = to || addDays(f, 30)
    const prod = await loadProduction(sb, f, t)
    const { data: links } = await sb.from('review_links').select('token, person_name, created_at').not('plan_id', 'is', null).order('created_at', { ascending: false })
    const linkOf = {}
    ;(links || []).forEach(l => { const k = lc(l.person_name); if (!linkOf[k]) linkOf[k] = `${APP_URL}/review-cal/${l.token}` })
    const out = []
    for (const e of prod) {
      const open = e.people.filter(p => p.status !== 'yellow')
      if (!open.length) continue
      out.push(`${e.event_name} — ${fmt(e.date)}:\n` + open.map(p => {
        const link = linkOf[lc(p.name)]
        return `  • ${nn(p.name)} — ${STATUS_LABEL[p.status] || 'לא נבדק'}${link ? `\n    לינק בדיקה: ${link}` : ''}`
      }).join('\n'))
    }
    return text(out.length ? `ממתינים לאישור בין ${fmt(f)} ל-${fmt(t)}:\n\n` + out.join('\n\n') : `כולם אישרו לכל האירועים בין ${fmt(f)} ל-${fmt(t)}. 🎉`)
  })

  server.registerTool('person_schedule', {
    title: 'שיבוצים ואילוצים של אדם',
    description: 'לאדם מסוים: באילו אירועים הוא משובץ (עם סטטוס) ואילו אילוצים הוא הגיש, בטווח תאריכים.',
    inputSchema: z.object({
      name: z.string().min(1).describe('שם האדם (או חלק ממנו)'),
      from: z.string().optional().describe('תאריך התחלה YYYY-MM-DD (ברירת מחדל: היום)'),
      to: z.string().optional().describe('תאריך סיום YYYY-MM-DD (ברירת מחדל: from + 60 ימים)'),
    }),
  }, async ({ name, from, to }) => {
    const sb = db()
    const f = from || todayIL()
    const t = to || addDays(f, 60)
    const key = lc(name)
    const prod = await loadProduction(sb, f, t)
    const assigned = []
    prod.forEach(e => e.people.forEach(p => { if (lc(p.name).includes(key)) assigned.push(`  • ${fmt(e.date)} — ${e.event_name}${e.venue ? ' · ' + e.venue : ''} — ${STATUS_LABEL[p.status] || 'לא נבדק'}`) }))
    const { data: cons } = await sb.from('crew_constraints').select('crew_name,date,date_to,available,hours,notes').ilike('crew_name', `%${nn(name)}%`).gte('date', f).lte('date', t).order('date')
    const conLines = (cons || []).map(c => `  • ${fmt(c.date)}${c.date_to && c.date_to !== c.date ? ' עד ' + fmt(c.date_to) : ''} — ${c.available ? 'זמין' : 'לא זמין'}${c.hours ? ' ' + c.hours : ''}${c.notes ? ' (' + c.notes + ')' : ''}`)
    return text(
      `${name} — ${fmt(f)} עד ${fmt(t)}\n\nשיבוצים:\n${assigned.length ? assigned.join('\n') : '  (אין שיבוצים)'}\n\nאילוצים:\n${conLines.length ? conLines.join('\n') : '  (אין אילוצים)'}`
    )
  })

  server.registerTool('board_cell', {
    title: 'תוכן תא בארון',
    description: 'מה נמצא בתא מסוים באחד הארונות: יפן (1–9), איה (A–H), נאפה (J–P או "מעל"). בלי תא — מחזיר את כל הארון.',
    inputSchema: z.object({
      board: z.enum(['japan', 'aya', 'napa']).describe('japan = יפן, aya = איה, napa = נאפה'),
      cell: z.string().optional().describe('מזהה התא כפי שמוצג: 1–9, A–H, J–P, או "מעל"'),
    }),
  }, async ({ board, cell }) => {
    const sb = db()
    const b = BOARDS.find(x => x.id === board)
    let q = sb.from(b.table).select('cell,content,position').order('cell').order('position')
    if (cell) {
      const want = nn(cell).toUpperCase()
      const key = Object.entries(b.cells).find(([, lbl]) => lbl.toUpperCase() === want || (want === 'מעל' && lbl.startsWith('מעל')))?.[0]
      if (!key) return text(`אין תא "${cell}" בארון ${b.label}.`)
      q = q.eq('cell', Number(key))
    }
    const { data, error } = await q
    if (error) return text('שגיאה: ' + error.message)
    if (!data?.length) return text(`ארון ${b.label}${cell ? ' תא ' + cell : ''}: ריק.`)
    const byCell = {}
    data.forEach(r => { if (nn(r.content)) (byCell[r.cell] ||= []).push(nn(r.content)) })
    const out = Object.keys(byCell).sort((a, b) => a - b).map(k => `תא ${b.cells[k] || k}:\n` + byCell[k].map(c => '  • ' + c).join('\n'))
    return text(`ארון ${b.label}\n\n` + out.join('\n\n'))
  })

}, {
  serverInfo: { name: 'hazira', version: '1.0.0' },
})

// ---------- הזדהות ----------
function authorized(req) {
  const expected = process.env.HAZIRA_MCP_KEY
  if (!expected) return false
  const h = req.headers.get('authorization') || ''
  const token = h.startsWith('Bearer ') ? h.slice(7).trim() : ''
  return token.length > 0 && token === expected
}

async function guarded(req) {
  if (!authorized(req)) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json', 'WWW-Authenticate': 'Bearer realm="hazira"' },
    })
  }
  return handler(req)
}

export { guarded as GET, guarded as POST, guarded as DELETE }
