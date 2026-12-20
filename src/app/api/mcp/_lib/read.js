// HAZIRA-MCP-READ-V4
import { z } from 'zod'
import { db, nn, lc, todayIL, addDays, fmt, STATUS_LABEL, BOARDS, BOARD_IDS, boardOf, cellKeyOf, scoped, text, APP_URL, DEPT_IDS, deptOf } from './common'

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
const DEPT = z.enum(DEPT_IDS).default('production').describe('production = הפקה טכנית (ברירת מחדל), ops = מחלקת תפעול')

export async function loadProduction(sb, from, to, dept) {
  const D = deptOf(dept)
  let q = sb.from(D.events).select('id, event_name, date, venue, type').is('deleted_at', null).order('date')
  if (from) q = q.gte('date', from)
  if (to) q = q.lte('date', to)
  const { data: evs, error } = await q
  if (error) throw new Error(error.message)
  const ids = (evs || []).map(e => e.id)
  const people = []
  for (let i = 0; i < ids.length; i += 25) {
    const { data: chunk, error: pe } = await sb.from(D.people).select('production_event_id, slot, name, status, note').in('production_event_id', ids.slice(i, i + 25))
    if (pe) throw new Error(pe.message)
    people.push(...(chunk || []))
  }
  const byEv = {}
  people.forEach(p => { if (nn(p.name)) (byEv[p.production_event_id] ||= []).push(p) })
  return (evs || []).map(e => ({ ...e, people: (byEv[e.id] || []).sort((a, b) => a.slot - b.slot) }))
}

export function crewLines(people) {
  if (!people.length) return '  (אין צוות משובץ)'
  return people.map(p => `  • ${nn(p.name)} — ${STATUS_LABEL[p.status] || p.status || 'לא נבדק'}${p.note ? ` (${p.note})` : ''} [משבצת ${p.slot}]`).join('\n')
}

export function registerReadTools(server) {

  server.registerTool('search', {
    title: 'חיפוש כללי בהזירה',
    description: 'חיפוש טקסט חופשי בכל הנתונים: אירועים, אנשי צוות, ציוד, אחסון, הארונות (יפן/איה/נאפה), המכולות (אדומה/כחולה) ומשימות. טוב לשאלות "איפה X?" או "יש לנו Y?". מחזיר גם מזהים (id) לשימוש בכלי העדכון.',
    inputSchema: z.object({ query: z.string().min(1).describe('מילה או ביטוי לחיפוש (עברית או אנגלית)') }),
    annotations: RO,
  }, async ({ query }) => {
    const sb = db()
    const like = `%${nn(query)}%`
    const [ev, crew, eq, st, tk] = await Promise.all([
      sb.from('events').select('id,title,date,time,venue,type').is('deleted_at', null).ilike('title', like).order('date').limit(20),
      sb.from('crew_members').select('full_name,role,dept,phone').eq('active', true).or(`full_name.ilike.${like},role.ilike.${like},dept.ilike.${like}`).limit(20),
      sb.from('equipment_items').select('name,units,location').ilike('name', like).limit(20),
      sb.from('storage_items').select('id,name,location,notes').or(`name.ilike.${like},location.ilike.${like},notes.ilike.${like}`).limit(20),
      sb.from('tasks').select('id,title,priority,done,dept').ilike('title', like).limit(20),
    ])
    const boardHits = []
    for (const b of BOARDS) {
      const { data } = await scoped(sb.from(b.table).select('id,cell,content'), b).ilike('content', like).limit(30)
      ;(data || []).forEach(r => boardHits.push(`  • ${r.content} — ${b.scope ? '' : 'ארון '}${b.label}, ${b.cells[r.cell] || r.cell} [${r.id}]`))
    }
    const out = []
    if (ev.data?.length) out.push('אירועים ביומן:\n' + ev.data.map(e => `  • ${e.title} — ${fmt(e.date)}${e.time ? ' ' + e.time : ''}${e.venue ? ' · ' + e.venue : ''} [${e.id}]`).join('\n'))
    if (crew.data?.length) out.push('אנשי צוות:\n' + crew.data.map(c => `  • ${c.full_name}${c.role ? ' — ' + c.role : ''}${c.dept ? ' (' + c.dept + ')' : ''}${c.phone ? ' · ' + c.phone : ''}`).join('\n'))
    if (eq.data?.length) out.push('ציוד:\n' + eq.data.map(e => `  • ${e.name}${e.units ? ' ×' + e.units : ''}${e.location ? ' — ' + e.location : ''}`).join('\n'))
    if (st.data?.length) out.push('אחסון:\n' + st.data.map(s => `  • ${s.name}${s.location ? ' — ' + s.location : ''}${s.notes ? ' (' + s.notes + ')' : ''}`).join('\n'))
    if (boardHits.length) out.push('ארונות ומכולות:\n' + boardHits.join('\n'))
    if (tk.data?.length) out.push('משימות:\n' + tk.data.map(t => `  • ${t.done ? '✓ ' : ''}${t.title}${t.dept ? ' (' + t.dept + ')' : ''} [${t.id}]`).join('\n'))
    return text(out.length ? out.join('\n\n') : `לא נמצא כלום עבור "${query}".`)
  })

  server.registerTool('upcoming_events', {
    title: 'אירועים קרובים עם הצוות שלהם',
    description: 'רשימת אירועים מהיומן בטווח תאריכים (ברירת מחדל: 7 הימים הקרובים), כולל הצוות המשובץ (הפקה טכנית, או מחלקת תפעול עם dept=ops) וסטטוס האישור של כל אחד. מחזיר מזהים של אירועי היומן ושל כרטיסי המחלקה.',
    inputSchema: z.object({
      from: z.string().optional().describe('תאריך התחלה YYYY-MM-DD (ברירת מחדל: היום)'),
      to: z.string().optional().describe('תאריך סיום YYYY-MM-DD (ברירת מחדל: from + 7 ימים)'),
      dept: DEPT,
    }),
    annotations: RO,
  }, async ({ from, to, dept }) => {
    const sb = db()
    const f = from || todayIL()
    const t = to || addDays(f, 7)
    const { data: evs, error } = await sb.from('events').select('id,title,date,time,venue,type').is('deleted_at', null).gte('date', f).lte('date', t).order('date').order('time')
    if (error) return text('שגיאה: ' + error.message)
    const prod = await loadProduction(sb, f, t, dept)
    const D = deptOf(dept)
    const lines = (evs || []).map(e => {
      const p = prod.find(x => lc(x.event_name) === lc(e.title) && x.date === e.date)
      const crew = p ? `  ${D.label}: [${p.id}]\n` + crewLines(p.people) : `  (לא קיים ב${D.label} — אפשר ליצור עם create_production_event)`
      return `${e.title} — ${fmt(e.date)}${e.time ? ' ' + e.time : ''}${e.venue ? ' · ' + e.venue : ''}${e.type ? ' · ' + e.type : ''} [${e.id}]\n${crew}`
    })
    return text(lines.length ? `אירועים ${fmt(f)} עד ${fmt(t)}:\n\n` + lines.join('\n\n') : `אין אירועים ביומן בין ${fmt(f)} ל-${fmt(t)}.`)
  })

  server.registerTool('event_crew', {
    title: 'צוות של אירוע',
    description: 'הצוות המשובץ לאירוע מסוים (הפקה טכנית, או מחלקת תפעול עם dept=ops), עם סטטוס אישור ומספר משבצת לכל אדם. מחפש לפי שם האירוע (חלקי) ואופציונלית תאריך.',
    inputSchema: z.object({
      name: z.string().min(1).describe('שם האירוע או חלק ממנו'),
      date: z.string().optional().describe('תאריך YYYY-MM-DD לצמצום, אם יש כמה מופעים'),
      dept: DEPT,
    }),
    annotations: RO,
  }, async ({ name, date, dept }) => {
    const sb = db(); const D = deptOf(dept)
    let q = sb.from(D.events).select('id, event_name, date, venue, type').is('deleted_at', null).ilike('event_name', `%${nn(name)}%`).order('date')
    if (date) q = q.eq('date', date)
    const { data: evs, error } = await q.limit(10)
    if (error) return text('שגיאה: ' + error.message)
    if (!evs?.length) return text(`לא נמצא אירוע ב${D.label} בשם "${name}"${date ? ' בתאריך ' + fmt(date) : ''}.`)
    const ids = evs.map(e => e.id)
    const { data: people } = await sb.from(D.people).select('production_event_id, slot, name, status, note').in('production_event_id', ids)
    const out = evs.map(e => {
      const ps = (people || []).filter(p => p.production_event_id === e.id && nn(p.name)).sort((a, b) => a.slot - b.slot)
      const ok = ps.filter(p => p.status === 'yellow').length
      return `${e.event_name} — ${fmt(e.date)}${e.venue ? ' · ' + e.venue : ''} [${e.id}]\n${crewLines(ps)}\n  סיכום: ${ok} מתוך ${ps.length} אישרו.`
    })
    return text(out.join('\n\n'))
  })

  server.registerTool('pending_confirmations', {
    title: 'מי עוד לא אישר',
    description: 'כל אנשי הצוות שעדיין לא אישרו (או סירבו) לאירועים בטווח תאריכים (הפקה טכנית, או מחלקת תפעול עם dept=ops), מקובצים לפי אירוע. כולל לינק הבדיקה האישי אם קיים.',
    inputSchema: z.object({
      from: z.string().optional().describe('תאריך התחלה YYYY-MM-DD (ברירת מחדל: היום)'),
      to: z.string().optional().describe('תאריך סיום YYYY-MM-DD (ברירת מחדל: from + 30 ימים)'),
      dept: DEPT,
    }),
    annotations: RO,
  }, async ({ from, to, dept }) => {
    const sb = db()
    const f = from || todayIL()
    const t = to || addDays(f, 30)
    const prod = await loadProduction(sb, f, t, dept)
    const { data: links } = await sb.from('review_links').select('token, person_name, created_at').eq('dept', dept || 'production').order('created_at', { ascending: false })
    const linkOf = {}
    ;(links || []).forEach(l => { const k = lc(l.person_name); if (!linkOf[k]) linkOf[k] = `${APP_URL}/review-cal/${l.token}` })
    const out = []
    for (const e of prod) {
      const open = e.people.filter(p => p.status !== 'yellow')
      if (!open.length) continue
      out.push(`${e.event_name} — ${fmt(e.date)} [${e.id}]:\n` + open.map(p => {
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
      dept: DEPT,
    }),
    annotations: RO,
  }, async ({ name, from, to, dept }) => {
    const sb = db()
    const f = from || todayIL()
    const t = to || addDays(f, 60)
    const key = lc(name)
    const prod = await loadProduction(sb, f, t, dept)
    const assigned = []
    prod.forEach(e => e.people.forEach(p => { if (lc(p.name).includes(key)) assigned.push(`  • ${fmt(e.date)} — ${e.event_name}${e.venue ? ' · ' + e.venue : ''} — ${STATUS_LABEL[p.status] || 'לא נבדק'} [${e.id}]`) }))
    const { data: cons } = await sb.from('crew_constraints').select('id,crew_name,date,date_to,available,hours,notes').ilike('crew_name', `%${nn(name)}%`).gte('date', f).lte('date', t).order('date')
    const conLines = (cons || []).map(c => `  • ${fmt(c.date)}${c.date_to && c.date_to !== c.date ? ' עד ' + fmt(c.date_to) : ''} — ${c.available ? 'זמין' : 'לא זמין'}${c.hours ? ' ' + c.hours : ''}${c.notes ? ' (' + c.notes + ')' : ''} [${c.id}]`)
    return text(`${name} — ${fmt(f)} עד ${fmt(t)}\n\nשיבוצים:\n${assigned.length ? assigned.join('\n') : '  (אין שיבוצים)'}\n\nאילוצים:\n${conLines.length ? conLines.join('\n') : '  (אין אילוצים)'}`)
  })

  server.registerTool('board_cell', {
    title: 'תוכן תא בארון או במכולה',
    description: 'מה נמצא בתא מסוים: ארונות יפן (1–9), איה (A–H), נאפה (J–P או "מעל"); מכולה אדומה — red-left (קיר שמאל), red-right (קיר ימין), red-back (קיר אחורי); מכולה כחולה — blue. בלי תא — מחזיר את כל הלוח. מחזיר מזהה לכל שורה לשימוש בכלי העדכון.',
    inputSchema: z.object({
      board: z.enum(BOARD_IDS).describe('japan/aya/napa = ארונות; red-left/red-right/red-back = קירות המכולה האדומה; blue = המכולה הכחולה'),
      cell: z.string().optional().describe('תא: בארונות 1–9 / A–H / J–P / "מעל"; במכולות שם התא (למשל "מדפים 1 · עליון", "כניסה") או מספרו'),
    }),
    annotations: RO,
  }, async ({ board, cell }) => {
    const sb = db()
    const b = boardOf(board)
    let q = scoped(sb.from(b.table).select('id,cell,content,position'), b).order('cell').order('position')
    if (cell) {
      const key = cellKeyOf(b, cell)
      if (!key) return text(`אין תא "${cell}" ב${b.label}. תאים: ${Object.values(b.cells).join(' / ')}`)
      q = q.eq('cell', key)
    }
    const { data, error } = await q
    if (error) return text('שגיאה: ' + error.message)
    if (!data?.length) return text(`${b.label}${cell ? ' — ' + cell : ''}: ריק.`)
    const byCell = {}
    data.forEach(r => { if (nn(r.content)) (byCell[r.cell] ||= []).push(r) })
    const out = Object.keys(byCell).sort((a, c) => a - c).map(k => `${b.scope ? '' : 'תא '}${b.cells[k] || k}:\n` + byCell[k].map(r => `  • ${nn(r.content)} [${r.id}]`).join('\n'))
    return text(`${b.scope ? '' : 'ארון '}${b.label}\n\n` + out.join('\n\n'))
  })

  server.registerTool('list_tasks', {
    title: 'רשימת משימות',
    description: 'המשימות הפתוחות (או כולן) עם עדיפות, מחלקה ומזהה.',
    inputSchema: z.object({ include_done: z.boolean().default(false).describe('לכלול גם משימות שבוצעו') }),
    annotations: RO,
  }, async ({ include_done }) => {
    const sb = db()
    let q = sb.from('tasks').select('id,title,body,priority,done,dept,due_date,created_by_name,created_at').order('created_at', { ascending: false }).limit(100)
    if (!include_done) q = q.eq('done', false)
    const { data, error } = await q
    if (error) return text('שגיאה: ' + error.message)
    if (!data?.length) return text('אין משימות.')
    return text(data.map(t => `  • ${t.done ? '✓ ' : ''}${t.title || '(ללא כותרת)'}${t.priority ? ' · ' + t.priority : ''}${t.due_date ? ' · יעד ' + fmt(t.due_date) : ''}${t.dept ? ' · ' + t.dept : ''}${t.body ? '\n    ' + t.body.slice(0, 120) : ''} [${t.id}]`).join('\n'))
  })

  server.registerTool('recent_activity', {
    title: 'יומן פעולות — מה נעשה דרך Claude',
    description: 'הפעולות האחרונות שבוצעו באפליקציה דרך המחבר (יצירה, עדכון, מחיקה, הודעות).',
    inputSchema: z.object({ limit: z.number().int().min(1).max(100).default(20) }),
    annotations: RO,
  }, async ({ limit }) => {
    const sb = db()
    const { data, error } = await sb.from('activity_log').select('created_at,tool,action,entity_type,summary').order('created_at', { ascending: false }).limit(limit)
    if (error) return text('שגיאה: ' + error.message)
    if (!data?.length) return text('אין פעולות ביומן.')
    return text(data.map(r => `  • ${new Date(r.created_at).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' })} — ${r.summary} (${r.tool})`).join('\n'))
  })
}
