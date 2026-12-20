// HAZIRA-MCP-WRITE-V4
// כלי כתיבה: כולם עם dry_run, רישום ביומן פעולות, ומטא-דאטה readOnlyHint:false.
// כלי מחיקה וכלי שליחת הודעות מסומנים destructiveHint:true.
import { z } from 'zod'
import {
  db, nn, lc, fmt, heDayName, isDate, STATUS_LABEL, STATUS_VALUES, SLOTS, VENUES,
  boardOf, cellKeyOf, scoped, withScope, BOARD_IDS, text, err, dry, logActivity,
  findCalendarEvent, findProductionEvent, describeEvent, ambiguous, notFound, APP_URL, DEPT_IDS, DEPTS, deptOf,
} from './common'

const W  = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
const WD = { readOnlyHint: false, destructiveHint: true,  idempotentHint: false, openWorldHint: false }
const DEPT = z.enum(DEPT_IDS).default('production').describe('production = הפקה טכנית (ברירת מחדל), ops = מחלקת תפעול')
const DRY = z.boolean().default(false).describe('true = לא לשנות כלום, רק להחזיר תיאור מדויק של מה שהיה משתנה')

const evSel = {
  event_id: z.string().optional().describe('מזהה אירוע היומן (עדיף, מתקבל מהכלים לקריאה)'),
  title: z.string().optional().describe('שם האירוע (אם אין מזהה)'),
  date: z.string().optional().describe('תאריך YYYY-MM-DD לדיוק (אם אין מזהה)'),
}
const peSel = {
  production_event_id: z.string().optional().describe('מזהה כרטיס האירוע במחלקה (עדיף)'),
  event_name: z.string().optional().describe('שם האירוע במחלקה (אם אין מזהה)'),
  date: z.string().optional().describe('תאריך YYYY-MM-DD לדיוק (אם אין מזהה)'),
  dept: DEPT,
}

async function pickCalendar(sb, a) {
  if (!a.event_id && !a.title) return { fail: err('צריך event_id או title.') }
  const r = await findCalendarEvent(sb, a)
  if (r.one) return { ev: r.one }
  return { fail: r.many.length ? ambiguous('אירוע ביומן', r.many, 'title') : notFound('אירוע ביומן') }
}
async function pickProduction(sb, a) {
  if (!a.production_event_id && !a.event_name) return { fail: err('צריך production_event_id או event_name.') }
  const r = await findProductionEvent(sb, a)
  if (r.one) return { ev: r.one }
  return { fail: r.many.length ? ambiguous('אירוע בהפקה', r.many, 'event_name') : notFound('אירוע בהפקה') }
}
const chk = (cond, msg) => (cond ? null : err(msg))

export function registerWriteTools(server) {

  // =========================================================
  // אירועים (יומן)
  // =========================================================
  server.registerTool('create_event', {
    title: 'יצירת אירוע ביומן',
    description: 'יוצר אירוע חדש ביומן (כמו "הוסף אירוע" בניהול אירועים). לא יוצר כרטיס בהפקה הטכנית — לשם כך create_production_event.',
    inputSchema: z.object({
      title: z.string().min(1).describe('שם האירוע'),
      date: z.string().describe('תאריך YYYY-MM-DD'),
      time: z.string().optional().describe('שעה HH:MM'),
      end_date: z.string().optional().describe('תאריך סיום YYYY-MM-DD (לאירוע רב-יומי)'),
      venue: z.string().optional().describe('אולם: ' + VENUES.join(' / ')),
      type: z.string().optional().describe('סוג האירוע (למשל show / rehearsal / residency / sketch)'),
      description: z.string().optional().describe('תיאור'),
      dry_run: DRY,
    }),
    annotations: W,
  }, async ({ title, date, time, end_date, venue, type, description, dry_run }) => {
    const bad = chk(isDate(date), 'date חייב להיות YYYY-MM-DD') || chk(!end_date || isDate(end_date), 'end_date חייב להיות YYYY-MM-DD')
    if (bad) return bad
    const sb = db()
    const payload = { title: nn(title), date, time: time || null, end_date: end_date || null, venue: venue || '', type: type || '', description: description || '', crew_notes: '' }
    const { data: dup } = await sb.from('events').select('id,title').is('deleted_at', null).eq('date', date).ilike('title', nn(title)).limit(1)
    const warn = dup?.length ? `\n⚠️ כבר קיים אירוע "${dup[0].title}" בתאריך הזה [${dup[0].id}].` : ''
    const what = `יצירת אירוע ביומן: "${payload.title}" — ${fmt(date)}${time ? ' ' + time : ''}${venue ? ' · ' + venue : ''}${type ? ' · ' + type : ''}${warn}`
    if (dry_run) return dry(what)
    const { data, error } = await sb.from('events').insert(payload).select().single()
    if (error) return err(error.message)
    await logActivity(sb, { tool: 'create_event', action: 'create', entity_type: 'event', entity_id: data.id, summary: `נוצר אירוע "${data.title}" ב-${fmt(date)}`, details: payload })
    return text(`✅ נוצר: ${describeEvent(data)}${warn}`)
  })

  server.registerTool('update_event', {
    title: 'עדכון אירוע ביומן',
    description: 'מעדכן שדות של אירוע קיים ביומן. שינוי שם/תאריך/אולם/סוג מופץ אוטומטית גם לכרטיס בהפקה הטכנית ולאילוצים המקושרים (כמו עריכה באפליקציה).',
    inputSchema: z.object({
      ...evSel,
      new_title: z.string().optional(), new_date: z.string().optional().describe('YYYY-MM-DD'),
      new_time: z.string().optional().describe('HH:MM, או "" למחיקה'), new_end_date: z.string().optional(),
      new_venue: z.string().optional(), new_type: z.string().optional(), new_description: z.string().optional(),
      dry_run: DRY,
    }),
    annotations: W,
  }, async (a) => {
    const sb = db()
    const { ev, fail } = await pickCalendar(sb, a); if (fail) return fail
    const patch = {}
    if (a.new_title !== undefined) patch.title = nn(a.new_title)
    if (a.new_date !== undefined) { if (!isDate(a.new_date)) return err('new_date חייב להיות YYYY-MM-DD'); patch.date = a.new_date }
    if (a.new_time !== undefined) patch.time = a.new_time || null
    if (a.new_end_date !== undefined) patch.end_date = a.new_end_date || null
    if (a.new_venue !== undefined) patch.venue = a.new_venue
    if (a.new_type !== undefined) patch.type = a.new_type
    if (a.new_description !== undefined) patch.description = a.new_description
    if (!Object.keys(patch).length) return err('לא צוין שום שדה לעדכון.')
    const changes = Object.entries(patch).map(([k, v]) => `  ${k}: "${ev[k] ?? ''}" → "${v ?? ''}"`).join('\n')
    // התאמה בהפקה טכנית ובמחלקת תפעול לפי שם+תאריך ישנים
    const matches = []
    for (const D of Object.values(DEPTS)) {
      let pq = sb.from(D.events).select('id,event_name,date').is('deleted_at', null)
      if (ev.date) pq = pq.eq('date', ev.date)
      const { data: prows } = await pq
      const m = (prows || []).find(r => lc(r.event_name) === lc(ev.title))
      if (m) matches.push({ D, id: m.id })
    }
    const pmatch = matches[0]
    const prop = matches.length ? matches.map(m => `\n  + מופץ לכרטיס ${m.D.label} [${m.id}]`).join('') : '\n  (אין כרטיס מחלקה תואם — לא מופץ)'
    const what = `עדכון אירוע ${describeEvent(ev)}:\n${changes}${prop}`
    if (dry_run_of(a)) return dry(what)
    const { error } = await sb.from('events').update(patch).eq('id', ev.id)
    if (error) return err(error.message)
    const notes = []
    if (pmatch && (patch.title !== undefined || patch.date !== undefined || patch.venue || patch.type)) {
      const pupd = {}
      if (patch.title !== undefined) pupd.event_name = patch.title
      if (patch.date !== undefined) { pupd.date = patch.date; pupd.day = heDayName(patch.date) }
      if (patch.venue) pupd.venue = patch.venue
      if (patch.type) pupd.type = patch.type
      for (const m of matches) {
        const { error: pe } = await sb.from(m.D.events).update(pupd).eq('id', m.id)
        notes.push(pe ? `⚠️ עדכון ${m.D.label} נכשל: ${pe.message}` : `הופץ ל${m.D.label}`)
      }
    }
    if (ev.date && (patch.title !== undefined || patch.date !== undefined)) {
      await sb.from('crew_constraints').update({ notes: patch.title ?? ev.title, date: patch.date ?? ev.date })
        .eq('date', ev.date).eq('notes', ev.title).eq('available', true).is('crew_member_id', null)
    }
    await logActivity(sb, { tool: 'update_event', action: 'update', entity_type: 'event', entity_id: ev.id, summary: `עודכן אירוע "${ev.title}" (${Object.keys(patch).join(', ')})`, details: { before: ev, patch } })
    return text(`✅ עודכן: ${describeEvent({ ...ev, ...patch })}\n${changes}${notes.length ? '\n' + notes.join('\n') : ''}`)
  })

  server.registerTool('delete_event', {
    title: 'מחיקת אירוע מהיומן',
    description: 'מעביר אירוע לפח (מחיקה רכה — ניתן לשחזר מניהול אירועים). לא נוגע בכרטיס ההפקה הטכנית.',
    inputSchema: z.object({ ...evSel, dry_run: DRY }),
    annotations: WD,
  }, async (a) => {
    const sb = db()
    const { ev, fail } = await pickCalendar(sb, a); if (fail) return fail
    if (ev.deleted_at) return err('האירוע כבר בפח.')
    const what = `העברה לפח של ${describeEvent(ev)}`
    if (dry_run_of(a)) return dry(what)
    const { error } = await sb.from('events').update({ deleted_at: new Date().toISOString() }).eq('id', ev.id)
    if (error) return err(error.message)
    await logActivity(sb, { tool: 'delete_event', action: 'delete', entity_type: 'event', entity_id: ev.id, summary: `אירוע "${ev.title}" (${fmt(ev.date)}) הועבר לפח`, details: ev })
    return text(`🗑️ הועבר לפח: ${describeEvent(ev)} (ניתן לשחזר מניהול אירועים)`)
  })

  // =========================================================
  // הפקה טכנית
  // =========================================================
  server.registerTool('create_production_event', {
    title: 'יצירת כרטיס אירוע במחלקה (ייבוא מהיומן)',
    description: 'מייבא אירוע מהיומן להפקה הטכנית (ברירת מחדל) או למחלקת תפעול (dept=ops) — כמו "ייבא מהיומן". חובה שהאירוע יהיה קיים ביומן.',
    inputSchema: z.object({ ...evSel, dept: DEPT, dry_run: DRY }),
    annotations: W,
  }, async (a) => {
    const sb = db(); const D = deptOf(a.dept)
    const { ev, fail } = await pickCalendar(sb, a); if (fail) return fail
    const { data: ex } = await sb.from(D.events).select('id,event_name,date').is('deleted_at', null).eq('date', ev.date)
    const exists = (ex || []).find(r => lc(r.event_name) === lc(ev.title))
    if (exists) return err(`כבר קיים כרטיס ב${D.label} לאירוע הזה [${exists.id}].`)
    const payload = { event_name: nn(ev.title), date: ev.date, day: heDayName(ev.date), venue: ev.venue || null, type: ev.type || null, notes: null }
    const what = `יצירת כרטיס ב${D.label}: "${payload.event_name}" — ${fmt(ev.date)}${ev.venue ? ' · ' + ev.venue : ''}`
    if (dry_run_of(a)) return dry(what)
    const { data, error } = await sb.from(D.events).insert(payload).select().single()
    if (error) return err(error.message)
    await logActivity(sb, { tool: 'create_production_event', action: 'create', entity_type: D.events, entity_id: data.id, summary: `נוצר כרטיס ${D.label} "${data.event_name}" ב-${fmt(data.date)}`, details: payload })
    return text(`✅ נוצר כרטיס ${D.label}: ${describeEvent(data)}`)
  })

  server.registerTool('assign_crew', {
    title: 'שיבוץ איש צוות לאירוע',
    description: 'משבץ אדם לאירוע בהפקה הטכנית או במחלקת תפעול (dept=ops) — משבצת פנויה ראשונה, או משבצת שצוינה. לא שולח שום הודעה — לשליחת בקשת אישור יש כלי נפרד (send_approval_requests).',
    inputSchema: z.object({
      ...peSel,
      name: z.string().min(1).describe('שם איש הצוות'),
      slot: z.number().int().min(0).max(SLOTS - 1).optional().describe('מספר משבצת 0–13 (ברירת מחדל: הפנויה הראשונה)'),
      status: z.enum(STATUS_VALUES).default('white').describe('סטטוס התחלתי: ' + STATUS_VALUES.map(s => `${s}=${STATUS_LABEL[s]}`).join(', ')),
      note: z.string().optional(),
      dry_run: DRY,
    }),
    annotations: W,
  }, async (a) => {
    const sb = db(); const D = deptOf(a.dept)
    const { ev, fail } = await pickProduction(sb, a); if (fail) return fail
    const { data: people } = await sb.from(D.people).select('slot,name,status').eq('production_event_id', ev.id)
    const rows = people || []
    const already = rows.find(p => nn(p.name) && lc(p.name) === lc(a.name))
    if (already) return err(`${nn(a.name)} כבר משובץ/ת לאירוע הזה (משבצת ${already.slot}, ${STATUS_LABEL[already.status]}). לשינוי סטטוס: update_crew_status.`)
    let slot = a.slot
    if (slot === undefined) {
      const used = new Set(rows.filter(p => nn(p.name)).map(p => p.slot))
      slot = [...Array(SLOTS).keys()].find(i => !used.has(i))
      if (slot === undefined) return err('כל 14 המשבצות תפוסות.')
    } else {
      const occ = rows.find(p => p.slot === slot && nn(p.name))
      if (occ) return err(`משבצת ${slot} תפוסה על ידי ${nn(occ.name)}.`)
    }
    const what = `שיבוץ ${nn(a.name)} ל-${describeEvent(ev)} במשבצת ${slot}, סטטוס ${STATUS_LABEL[a.status]}${a.note ? ` (${a.note})` : ''}`
    if (dry_run_of(a)) return dry(what)
    const { error } = await sb.from(D.people).upsert({ production_event_id: ev.id, slot, name: nn(a.name), status: a.status, note: a.note || '' }, { onConflict: 'production_event_id,slot' })
    if (error) return err(error.message)
    await logActivity(sb, { tool: 'assign_crew', action: 'assign', entity_type: D.people, entity_id: `${ev.id}:${slot}`, summary: `${nn(a.name)} שובץ/ה ל"${ev.event_name}" (${fmt(ev.date)})`, details: { event: ev.event_name, date: ev.date, slot, status: a.status } })
    return text(`✅ ${what}`)
  })

  server.registerTool('update_crew_status', {
    title: 'עדכון סטטוס של איש צוות באירוע',
    description: 'משנה את סטטוס האישור של אדם המשובץ לאירוע (לא נבדק / מוכן לבדיקה / נשלח / אישר / לא יכול / דורש בירור). לא שולח הודעות.',
    inputSchema: z.object({
      ...peSel,
      name: z.string().min(1).describe('שם איש הצוות'),
      status: z.enum(STATUS_VALUES).describe(STATUS_VALUES.map(s => `${s}=${STATUS_LABEL[s]}`).join(', ')),
      note: z.string().optional().describe('הערה (למשל סיבת סירוב)'),
      dry_run: DRY,
    }),
    annotations: W,
  }, async (a) => {
    const sb = db(); const D = deptOf(a.dept)
    const { ev, fail } = await pickProduction(sb, a); if (fail) return fail
    const { data: people } = await sb.from(D.people).select('slot,name,status,note').eq('production_event_id', ev.id)
    const p = (people || []).find(x => nn(x.name) && lc(x.name) === lc(a.name)) || (people || []).find(x => lc(x.name).includes(lc(a.name)))
    if (!p) return err(`${nn(a.name)} לא משובץ/ת ל"${ev.event_name}". לשיבוץ: assign_crew.`)
    const what = `${nn(p.name)} ב-${describeEvent(ev)}: ${STATUS_LABEL[p.status]} → ${STATUS_LABEL[a.status]}${a.note !== undefined ? ` (הערה: "${a.note}")` : ''}`
    if (dry_run_of(a)) return dry(what)
    const { error } = await sb.from(D.people).upsert({ production_event_id: ev.id, slot: p.slot, name: p.name, status: a.status, note: a.note ?? p.note ?? '' }, { onConflict: 'production_event_id,slot' })
    if (error) return err(error.message)
    await logActivity(sb, { tool: 'update_crew_status', action: 'update', entity_type: D.people, entity_id: `${ev.id}:${p.slot}`, summary: `${nn(p.name)} ב"${ev.event_name}": ${STATUS_LABEL[p.status]} → ${STATUS_LABEL[a.status]}`, details: { from: p.status, to: a.status, note: a.note } })
    return text(`✅ ${what}`)
  })

  server.registerTool('delete_crew_assignment', {
    title: 'הסרת שיבוץ של איש צוות',
    description: 'מסיר אדם מהצוות של אירוע בהפקה הטכנית (מפנה את המשבצת).',
    inputSchema: z.object({ ...peSel, name: z.string().min(1), dry_run: DRY }),
    annotations: WD,
  }, async (a) => {
    const sb = db(); const D = deptOf(a.dept)
    const { ev, fail } = await pickProduction(sb, a); if (fail) return fail
    const { data: people } = await sb.from(D.people).select('slot,name,status').eq('production_event_id', ev.id)
    const p = (people || []).find(x => nn(x.name) && lc(x.name) === lc(a.name))
    if (!p) return err(`${nn(a.name)} לא משובץ/ת ל"${ev.event_name}".`)
    const what = `הסרת ${nn(p.name)} (משבצת ${p.slot}, ${STATUS_LABEL[p.status]}) מ-${describeEvent(ev)}`
    if (dry_run_of(a)) return dry(what)
    const { error } = await sb.from(D.people).delete().eq('production_event_id', ev.id).eq('slot', p.slot)
    if (error) return err(error.message)
    await logActivity(sb, { tool: 'delete_crew_assignment', action: 'delete', entity_type: D.people, entity_id: `${ev.id}:${p.slot}`, summary: `${nn(p.name)} הוסר/ה מ"${ev.event_name}" (${fmt(ev.date)})`, details: p })
    return text(`🗑️ ${what}`)
  })

  // =========================================================
  // ארונות (יפן / איה / נאפה)
  // =========================================================
  const boardSel = { board: z.enum(BOARD_IDS).describe('japan/aya/napa = ארונות; red-left/red-right/red-back = קירות המכולה האדומה; blue = המכולה הכחולה') }
  async function touchCell(sb, b, cell) { await sb.from(b.cellsTable).upsert(withScope(b, { cell, updated_at: new Date().toISOString() }), { onConflict: b.scope ? `${b.scope.col},cell` : 'cell' }) }
  async function findRow(sb, b, { row_id, cell, match }) {
    if (row_id) { const { data } = await scoped(sb.from(b.table).select('*'), b).eq('id', row_id).maybeSingle(); return data ? { row: data } : { fail: notFound('שורה בלוח') } }
    if (!cell || !match) return { fail: err('צריך row_id, או cell + match.') }
    const key = cellKeyOf(b, cell); if (!key) return { fail: err(`אין תא "${cell}" בארון ${b.label}.`) }
    const { data } = await scoped(sb.from(b.table).select('*'), b).eq('cell', key).ilike('content', `%${nn(match)}%`)
    const rows = data || []
    if (rows.length === 1) return { row: rows[0] }
    if (!rows.length) return { fail: err(`לא נמצאה שורה עם "${match}" בתא ${cell}.`) }
    return { fail: err(`נמצאו ${rows.length} שורות עם "${match}" בתא ${cell} — ציין row_id:\n` + rows.map(r => `  • ${r.content} [${r.id}]`).join('\n')) }
  }

  server.registerTool('create_board_row', {
    title: 'הוספת פריט לתא בארון או במכולה',
    description: 'מוסיף שורת תוכן לתא בארון (יפן 1–9 / איה A–H / נאפה J–P או "מעל") או בקיר מכולה (לפי שם התא, למשל "מדפים 1 · עליון").',
    inputSchema: z.object({ ...boardSel, cell: z.string().describe('תא כפי שמוצג'), content: z.string().min(1), dry_run: DRY }),
    annotations: W,
  }, async (a) => {
    const sb = db(); const b = boardOf(a.board)
    const key = cellKeyOf(b, a.cell); if (!key) return err(`אין תא "${a.cell}" בארון ${b.label}.`)
    const { data: ex } = await scoped(sb.from(b.table).select('position'), b).eq('cell', key)
    const pos = (ex || []).reduce((m, r) => Math.max(m, r.position || 0), 0) + 1
    const what = `הוספה ל${b.label}, ${b.cells[key]}: "${nn(a.content)}"`
    if (dry_run_of(a)) return dry(what)
    const { data, error } = await sb.from(b.table).insert(withScope(b, { cell: key, content: nn(a.content), position: pos })).select().single()
    if (error) return err(error.message)
    await touchCell(sb, b, key)
    await logActivity(sb, { tool: 'create_board_row', action: 'create', entity_type: b.table, entity_id: data.id, summary: `נוסף "${nn(a.content)}" ל${b.label} ${b.cells[key]}`, details: data })
    return text(`✅ ${what} [${data.id}]`)
  })

  server.registerTool('update_board_row', {
    title: 'עריכת פריט בארון',
    description: 'משנה את הטקסט של שורה בארון. זיהוי לפי row_id (מהכלים לקריאה) או לפי תא + טקסט קיים.',
    inputSchema: z.object({ ...boardSel, row_id: z.string().optional(), cell: z.string().optional(), match: z.string().optional().describe('חלק מהטקסט הקיים'), new_content: z.string().min(1), dry_run: DRY }),
    annotations: W,
  }, async (a) => {
    const sb = db(); const b = boardOf(a.board)
    const { row, fail } = await findRow(sb, b, a); if (fail) return fail
    const what = `${b.label}, ${b.cells[row.cell]}: "${row.content}" → "${nn(a.new_content)}"`
    if (dry_run_of(a)) return dry(what)
    const { error } = await sb.from(b.table).update({ content: nn(a.new_content) }).eq('id', row.id)
    if (error) return err(error.message)
    await touchCell(sb, b, row.cell)
    await logActivity(sb, { tool: 'update_board_row', action: 'update', entity_type: b.table, entity_id: row.id, summary: what, details: { before: row.content, after: nn(a.new_content) } })
    return text(`✅ ${what}`)
  })

  server.registerTool('move_board_row', {
    title: 'העברת פריט לתא אחר',
    description: 'מעביר שורה לתא אחר, באותו ארון או בארון אחר.',
    inputSchema: z.object({ ...boardSel, row_id: z.string().optional(), cell: z.string().optional(), match: z.string().optional(), to_board: z.enum(BOARD_IDS).optional().describe('ארון יעד (ברירת מחדל: אותו ארון)'), to_cell: z.string().describe('תא יעד'), dry_run: DRY }),
    annotations: W,
  }, async (a) => {
    const sb = db(); const b = boardOf(a.board); const tb = boardOf(a.to_board || a.board)
    const { row, fail } = await findRow(sb, b, a); if (fail) return fail
    const toKey = cellKeyOf(tb, a.to_cell); if (!toKey) return err(`אין תא "${a.to_cell}" בארון ${tb.label}.`)
    const what = `העברת "${row.content}" מ${b.label} ${b.cells[row.cell]} → ${tb.label} ${tb.cells[toKey]}`
    if (dry_run_of(a)) return dry(what)
    const { data: ex } = await scoped(sb.from(tb.table).select('position'), tb).eq('cell', toKey)
    const pos = (ex || []).reduce((m, r) => Math.max(m, r.position || 0), 0) + 1
    let newId = row.id
    if (tb.id === b.id) {
      const { error } = await sb.from(b.table).update({ cell: toKey, position: pos }).eq('id', row.id); if (error) return err(error.message)
    } else {
      const { data, error } = await sb.from(tb.table).insert(withScope(tb, { cell: toKey, content: row.content, position: pos })).select().single(); if (error) return err(error.message)
      const { error: de } = await sb.from(b.table).delete().eq('id', row.id); if (de) return err('הועתק ליעד אך המחיקה מהמקור נכשלה: ' + de.message)
      newId = data.id
    }
    await touchCell(sb, b, row.cell); await touchCell(sb, tb, toKey)
    await logActivity(sb, { tool: 'move_board_row', action: 'move', entity_type: tb.table, entity_id: newId, summary: what, details: { from: { board: b.id, cell: row.cell }, to: { board: tb.id, cell: toKey } } })
    return text(`✅ ${what} [${newId}]`)
  })

  server.registerTool('delete_board_row', {
    title: 'מחיקת פריט מארון',
    description: 'מוחק שורה מארון לצמיתות.',
    inputSchema: z.object({ ...boardSel, row_id: z.string().optional(), cell: z.string().optional(), match: z.string().optional(), dry_run: DRY }),
    annotations: WD,
  }, async (a) => {
    const sb = db(); const b = boardOf(a.board)
    const { row, fail } = await findRow(sb, b, a); if (fail) return fail
    const what = `מחיקת "${row.content}" מ${b.label} ${b.cells[row.cell]}`
    if (dry_run_of(a)) return dry(what)
    const { error } = await sb.from(b.table).delete().eq('id', row.id)
    if (error) return err(error.message)
    await touchCell(sb, b, row.cell)
    await logActivity(sb, { tool: 'delete_board_row', action: 'delete', entity_type: b.table, entity_id: row.id, summary: what, details: row })
    return text(`🗑️ ${what}`)
  })

  // =========================================================
  // משימות
  // =========================================================
  async function findTask(sb, { task_id, match }) {
    if (task_id) { const { data } = await sb.from('tasks').select('*').eq('id', task_id).maybeSingle(); return data ? { task: data } : { fail: notFound('משימה') } }
    if (!match) return { fail: err('צריך task_id או match.') }
    const { data } = await sb.from('tasks').select('*').ilike('title', `%${nn(match)}%`).order('created_at', { ascending: false }).limit(10)
    const rows = data || []
    if (rows.length === 1) return { task: rows[0] }
    if (!rows.length) return { fail: err(`לא נמצאה משימה עם "${match}".`) }
    return { fail: err(`נמצאו ${rows.length} משימות — ציין task_id:\n` + rows.map(t => `  • ${t.done ? '✓ ' : ''}${t.title} [${t.id}]`).join('\n')) }
  }

  server.registerTool('create_task', {
    title: 'יצירת משימה',
    description: 'יוצר משימה חדשה בלוח המשימות. נרשמת כנוצרה "דרך Claude".',
    inputSchema: z.object({
      title: z.string().min(1), body: z.string().optional().describe('פירוט'),
      priority: z.enum(['רגיל', 'דחוף']).default('רגיל'),
      due_date: z.string().optional().describe('תאריך יעד YYYY-MM-DD (מופיע בלוח המשימות לפי יום)'),
      assignee_name: z.string().optional().describe('שם המשתמש שאחראי (מתוך הפרופילים באפליקציה)'),
      dry_run: DRY,
    }),
    annotations: W,
  }, async (a) => {
    if (a.due_date && !isDate(a.due_date)) return err('due_date חייב להיות YYYY-MM-DD')
    const sb = db()
    let assignee = null
    if (a.assignee_name) {
      const { data } = await sb.from('profiles').select('id,full_name').ilike('full_name', `%${nn(a.assignee_name)}%`).limit(5)
      if (!data?.length) return err(`לא נמצא משתמש בשם "${a.assignee_name}".`)
      if (data.length > 1) return err('כמה משתמשים מתאימים: ' + data.map(p => p.full_name).join(', '))
      assignee = data[0]
    }
    const payload = { title: nn(a.title), body: a.body || '', done: false, visible_to: [], priority: a.priority, due_date: a.due_date || null, assignee_id: assignee?.id || null, created_by: null, created_by_name: 'Claude' }
    const what = `יצירת משימה "${payload.title}" (${a.priority})${a.due_date ? ' — יעד: ' + fmt(a.due_date) : ''}${assignee ? ' — אחראי: ' + assignee.full_name : ''}${a.body ? '\n  ' + a.body : ''}`
    if (dry_run_of(a)) return dry(what)
    const { data, error } = await sb.from('tasks').insert(payload).select().single()
    if (error) return err(error.message)
    await logActivity(sb, { tool: 'create_task', action: 'create', entity_type: 'task', entity_id: data.id, summary: `נוצרה משימה "${data.title}"`, details: payload })
    return text(`✅ ${what} [${data.id}]`)
  })

  server.registerTool('update_task', {
    title: 'עדכון משימה',
    description: 'מעדכן כותרת / פירוט / עדיפות / סימון בוצע של משימה.',
    inputSchema: z.object({
      task_id: z.string().optional(), match: z.string().optional().describe('חלק מהכותרת (אם אין מזהה)'),
      new_title: z.string().optional(), new_body: z.string().optional(), new_priority: z.enum(['רגיל', 'דחוף']).optional(), done: z.boolean().optional(),
      new_due_date: z.string().optional().describe('תאריך יעד YYYY-MM-DD, או "" למחיקת התאריך'),
      dry_run: DRY,
    }),
    annotations: W,
  }, async (a) => {
    const sb = db()
    const { task, fail } = await findTask(sb, a); if (fail) return fail
    const patch = {}
    if (a.new_title !== undefined) patch.title = nn(a.new_title)
    if (a.new_body !== undefined) patch.body = a.new_body
    if (a.new_priority !== undefined) patch.priority = a.new_priority
    if (a.done !== undefined) patch.done = a.done
    if (a.new_due_date !== undefined) { if (a.new_due_date && !isDate(a.new_due_date)) return err('new_due_date חייב להיות YYYY-MM-DD'); patch.due_date = a.new_due_date || null }
    if (!Object.keys(patch).length) return err('לא צוין שום שדה לעדכון.')
    const changes = Object.entries(patch).map(([k, v]) => `  ${k}: "${task[k] ?? ''}" → "${v ?? ''}"`).join('\n')
    const what = `עדכון משימה "${task.title}" [${task.id}]:\n${changes}`
    if (dry_run_of(a)) return dry(what)
    const { error } = await sb.from('tasks').update(patch).eq('id', task.id)
    if (error) return err(error.message)
    await logActivity(sb, { tool: 'update_task', action: 'update', entity_type: 'task', entity_id: task.id, summary: `עודכנה משימה "${task.title}" (${Object.keys(patch).join(', ')})`, details: { before: task, patch } })
    return text(`✅ ${what}`)
  })

  server.registerTool('delete_task', {
    title: 'מחיקת משימה',
    description: 'מוחק משימה לצמיתות.',
    inputSchema: z.object({ task_id: z.string().optional(), match: z.string().optional(), dry_run: DRY }),
    annotations: WD,
  }, async (a) => {
    const sb = db()
    const { task, fail } = await findTask(sb, a); if (fail) return fail
    const what = `מחיקת משימה "${task.title}" [${task.id}]`
    if (dry_run_of(a)) return dry(what)
    const { error } = await sb.from('tasks').delete().eq('id', task.id)
    if (error) return err(error.message)
    await logActivity(sb, { tool: 'delete_task', action: 'delete', entity_type: 'task', entity_id: task.id, summary: what, details: task })
    return text(`🗑️ ${what}`)
  })

  // =========================================================
  // אילוצים
  // =========================================================
  server.registerTool('create_constraint', {
    title: 'הוספת אילוץ לאיש צוות',
    description: 'רושם אילוץ זמינות לאדם בתאריך (כמו הטופס ביומן): זמין / לא זמין + הערה.',
    inputSchema: z.object({
      crew_name: z.string().min(1), date: z.string().describe('YYYY-MM-DD'),
      available: z.boolean().default(false).describe('false = לא זמין (ברירת מחדל), true = זמין'),
      notes: z.string().optional(), dry_run: DRY,
    }),
    annotations: W,
  }, async (a) => {
    if (!isDate(a.date)) return err('date חייב להיות YYYY-MM-DD')
    const sb = db()
    const payload = { crew_member_id: null, crew_name: nn(a.crew_name), date: a.date, available: a.available, notes: a.notes || '' }
    const what = `אילוץ: ${payload.crew_name} — ${fmt(a.date)} — ${a.available ? 'זמין' : 'לא זמין'}${a.notes ? ` (${a.notes})` : ''}`
    if (dry_run_of(a)) return dry(what)
    const { data, error } = await sb.from('crew_constraints').insert(payload).select().single()
    if (error) return err(error.message)
    await logActivity(sb, { tool: 'create_constraint', action: 'create', entity_type: 'crew_constraint', entity_id: data.id, summary: what, details: payload })
    return text(`✅ ${what} [${data.id}]`)
  })

  server.registerTool('delete_constraint', {
    title: 'מחיקת אילוץ',
    description: 'מוחק אילוץ לפי מזהה, או לפי שם + תאריך.',
    inputSchema: z.object({ constraint_id: z.string().optional(), crew_name: z.string().optional(), date: z.string().optional(), dry_run: DRY }),
    annotations: WD,
  }, async (a) => {
    const sb = db()
    let row = null
    if (a.constraint_id) { const { data } = await sb.from('crew_constraints').select('*').eq('id', a.constraint_id).maybeSingle(); row = data }
    else {
      if (!a.crew_name || !a.date) return err('צריך constraint_id, או crew_name + date.')
      const { data } = await sb.from('crew_constraints').select('*').ilike('crew_name', `%${nn(a.crew_name)}%`).eq('date', a.date)
      if ((data || []).length > 1) return err(`נמצאו ${data.length} אילוצים — ציין constraint_id:\n` + data.map(c => `  • ${c.crew_name} ${c.available ? 'זמין' : 'לא זמין'} ${c.notes || ''} [${c.id}]`).join('\n'))
      row = data?.[0] || null
    }
    if (!row) return notFound('אילוץ')
    const what = `מחיקת אילוץ: ${row.crew_name} — ${fmt(row.date)} — ${row.available ? 'זמין' : 'לא זמין'}${row.notes ? ` (${row.notes})` : ''} [${row.id}]`
    if (dry_run_of(a)) return dry(what)
    const { error } = await sb.from('crew_constraints').delete().eq('id', row.id)
    if (error) return err(error.message)
    await logActivity(sb, { tool: 'delete_constraint', action: 'delete', entity_type: 'crew_constraint', entity_id: row.id, summary: what, details: row })
    return text(`🗑️ ${what}`)
  })

  // =========================================================
  // הודעות ובקשות אישור — כלים נפרדים, לא תופעת לוואי של שיבוץ
  // =========================================================
  server.registerTool('send_message', {
    title: 'שליחת הודעה פנימית באפליקציה',
    description: 'שולח הודעה בתיבת ההודעות של הזירה — לכולם, למחלקה, או למשתמש מסוים. ההודעה מסומנת כנשלחה דרך Claude. זהו הכלי היחיד ששולח הודעות; שיבוץ ועדכון סטטוס לא שולחים כלום.',
    inputSchema: z.object({
      body: z.string().min(1).describe('תוכן ההודעה'),
      to: z.enum(['all', 'dept', 'person']).default('all'),
      dept: z.string().optional().describe('שם המחלקה (כש-to=dept)'),
      person_name: z.string().optional().describe('שם המשתמש (כש-to=person)'),
      priority: z.enum(['רגיל', 'דחוף']).default('רגיל'),
      dry_run: DRY,
    }),
    annotations: WD,
  }, async (a) => {
    const sb = db()
    const payload = { body: 'דרך Claude: ' + a.body.trim(), priority: a.priority, read: false, released: true }
    let target = 'כולם'
    if (a.to === 'all') payload.to_dept = 'all'
    else if (a.to === 'dept') { if (!a.dept) return err('צריך dept.'); payload.to_dept = a.dept; target = 'מחלקת ' + a.dept }
    else {
      if (!a.person_name) return err('צריך person_name.')
      const { data } = await sb.from('profiles').select('id,full_name').ilike('full_name', `%${nn(a.person_name)}%`).limit(5)
      if (!data?.length) return err(`לא נמצא משתמש בשם "${a.person_name}".`)
      if (data.length > 1) return err('כמה משתמשים מתאימים: ' + data.map(p => p.full_name).join(', '))
      payload.to_user = data[0].id; target = data[0].full_name
      const { data: cm } = await sb.from('crew_members').select('id').eq('user_id', data[0].id).maybeSingle()
      if (cm) payload.to_crew_id = cm.id
    }
    // השולח: בעל המחבר (לפי HAZIRA_MCP_OWNER_EMAIL) או המנהל הראשון
    let sender = null
    if (process.env.HAZIRA_MCP_OWNER_EMAIL) { const { data } = await sb.from('profiles').select('id,full_name').eq('email', process.env.HAZIRA_MCP_OWNER_EMAIL).maybeSingle(); sender = data }
    if (!sender) { const { data } = await sb.from('profiles').select('id,full_name').eq('is_manager', true).order('created_at').limit(1); sender = data?.[0] || null }
    if (sender) payload.sender_id = sender.id
    const what = `הודעה אל ${target} (${a.priority})${sender ? ' מאת ' + sender.full_name : ''}:\n  "${payload.body}"`
    if (dry_run_of(a)) return dry(what)
    const { data, error } = await sb.from('messages').insert(payload).select().single()
    if (error) return err(error.message)
    await logActivity(sb, { tool: 'send_message', action: 'send', entity_type: 'message', entity_id: data.id, summary: `נשלחה הודעה אל ${target}`, details: payload })
    return text(`📨 נשלח. ${what}`)
  })

  server.registerTool('send_approval_requests', {
    title: 'יצירת/רענון לינקי בדיקה לתוכנית',
    description: 'כמו "שלח לבדיקה" בתוכניות עבודה: בונה לכל איש צוות בתוכנית לינק אישי לאישור/סירוב מכל האירועים המקושרים, ומחזיר את הלינקים לשליחה. לא שולח בעצמו הודעות (אין ערוץ ישיר לאנשי צוות) — את הלינק שולחים בוואטסאפ או עם send_message. סימונים קיימים נשמרים.',
    inputSchema: z.object({
      plan_name: z.string().min(1).describe('שם תוכנית העבודה (או חלק ממנו)'),
      person_name: z.string().optional().describe('רק לאדם הזה (ברירת מחדל: כולם בתוכנית)'),
      dry_run: DRY,
    }),
    annotations: WD,
  }, async (a) => {
    const sb = db()
    const { data: plans } = await sb.from('project_plans').select('id,name').ilike('name', `%${nn(a.plan_name)}%`).limit(10)
    if (!plans?.length) return err(`לא נמצאה תוכנית "${a.plan_name}".`)
    if (plans.length > 1) return err('כמה תוכניות מתאימות: ' + plans.map(p => p.name).join(', '))
    const plan = plans[0]
    const { data: cells } = await sb.from('project_plan_cells').select('source_event_id').eq('plan_id', plan.id).not('source_event_id', 'is', null)
    const eventIds = [...new Set((cells || []).map(c => c.source_event_id))]
    if (!eventIds.length) return err('אין אירועים מקושרים בתוכנית.')
    const [{ data: evs }, { data: ppl }] = await Promise.all([
      sb.from('production_events').select('id,event_name,date,venue').in('id', eventIds),
      sb.from('production_people').select('production_event_id,slot,name,status').in('production_event_id', eventIds),
    ])
    const evMap = {}; (evs || []).forEach(e => { evMap[e.id] = e })
    const byPerson = {}
    ;(ppl || []).forEach(r => {
      const ev = evMap[r.production_event_id]; if (!ev || !nn(r.name)) return
      const nm = nn(r.name)
      ;(byPerson[nm] ||= []).push({ source: 'production', key: ev.id + ':' + r.slot, eid: ev.id, slot: r.slot, name: nm, event_name: ev.event_name || '', date: ev.date || '', venue: ev.venue || '' })
    })
    let names = Object.keys(byPerson)
    if (a.person_name) { names = names.filter(n => lc(n).includes(lc(a.person_name))); if (!names.length) return err(`${a.person_name} לא מופיע/ה בתוכנית.`) }
    const { data: existing } = await sb.from('review_links').select('token,person_name').eq('plan_id', plan.id)
    const existByName = {}; (existing || []).forEach(l => { existByName[lc(l.person_name)] = l })
    const plan_lines = names.map(nm => `  • ${nm} — ${byPerson[nm].length} אירועים — ${existByName[lc(nm)] ? 'רענון לינק קיים' : 'לינק חדש'}`).join('\n')
    if (dry_run_of(a)) return dry(`תוכנית "${plan.name}":\n${plan_lines}`)
    const out = []
    for (const nm of names) {
      const items = byPerson[nm].sort((x, y) => (x.date || '').localeCompare(y.date || ''))
      const ex = existByName[lc(nm)]
      let token = ex?.token
      if (ex) { const { error } = await sb.from('review_links').update({ items }).eq('token', ex.token); if (error) { out.push(`  • ${nm}: ⚠️ ${error.message}`); continue } }
      else { token = crypto.randomUUID(); const { error } = await sb.from('review_links').insert({ token, person_name: nm, created_by: null, items, plan_id: plan.id }); if (error) { out.push(`  • ${nm}: ⚠️ ${error.message}`); continue } }
      out.push(`  • ${nm} (${items.length} אירועים): ${APP_URL}/review-cal/${token}`)
    }
    await logActivity(sb, { tool: 'send_approval_requests', action: 'send', entity_type: 'review_links', entity_id: plan.id, summary: `לינקי בדיקה לתוכנית "${plan.name}" (${names.length} אנשים)`, details: { plan: plan.name, names } })
    return text(`🔗 לינקי בדיקה לתוכנית "${plan.name}":\n${out.join('\n')}\n\nשלח כל לינק לאדם שלו (וואטסאפ / send_message).`)
  })
}

function dry_run_of(a) { return a.dry_run === true }
