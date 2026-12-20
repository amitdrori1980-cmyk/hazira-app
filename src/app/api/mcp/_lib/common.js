// HAZIRA-MCP-COMMON-V3
import { createClient } from '@supabase/supabase-js'

export const APP_URL = 'https://hazira-app.vercel.app'

export function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  return createClient(url, key, { auth: { persistSession: false } })
}

// ---------- נרמול ותאריכים ----------
export const HE_DAYS = ['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת']
export const nn = s => (s || '').normalize('NFC').replace(/[\u200e\u200f\u202a-\u202e\u200b-\u200d\ufeff]/g, '').trim().replace(/\s+/g, ' ')
export const lc = s => nn(s).toLowerCase()

export function todayIL() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const g = t => p.find(x => x.type === t).value
  return `${g('year')}-${g('month')}-${g('day')}`
}
export function addDays(ds, n) {
  const [y, m, d] = ds.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}
export function heDayName(ds) {
  if (!ds) return null
  const [y, m, d] = String(ds).split('-').map(Number)
  if (!y || !m || !d) return null
  return HE_DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
}
export function fmt(ds) {
  if (!ds) return ''
  const [y, m, d] = ds.split('-').map(Number)
  return `יום ${heDayName(ds)} ${d}.${m}.${y}`
}
export const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '')

// ---------- קבועים מהאפליקציה ----------
export const STATUS_LABEL = { white: 'לא נבדק', green: 'מוכן לבדיקה', teal: 'נשלח, ממתין לתשובה', yellow: 'אישר', red: 'לא יכול', purple: 'דורש בירור' }
export const STATUS_VALUES = Object.keys(STATUS_LABEL)
export const SLOTS = 14
// מחלקות: הפקה טכנית ומחלקת תפעול — אותו מבנה, טבלאות שונות
export const DEPTS = {
  production: { id: 'production', label: 'הפקה טכנית', events: 'production_events', people: 'production_people' },
  ops:        { id: 'ops',        label: 'מחלקת תפעול', events: 'ops_events',        people: 'ops_people' },
}
export const DEPT_IDS = Object.keys(DEPTS)
export const deptOf = d => DEPTS[d] || DEPTS.production
export const VENUES = ['אולם 1','אולם 2','אולם 3','אולם 4','אולם 5','תיאטרון הבית','דירה']

export const BOARDS = [
  { id: 'japan', label: 'יפן',  table: 'japan_rows', cellsTable: 'japan_cells', cells: { 1:'1',2:'2',3:'3',4:'4',5:'5',6:'6',7:'7',8:'8',9:'9' } },
  { id: 'aya',   label: 'איה',  table: 'aya_rows',   cellsTable: 'aya_cells',   cells: { 1:'A',2:'B',3:'C',4:'D',5:'E',6:'F',7:'G',8:'H' } },
  { id: 'napa',  label: 'נאפה', table: 'napa_rows',  cellsTable: 'napa_cells',  cells: { 1:'J',2:'K',3:'L',4:'M',5:'N',6:'O',7:'P',8:'מעל הנאפה' } },
  // מכולות — כל הקירות בטבלה אחת, מסוננים לפי wall
  { id: 'red-left',  label: 'מכולה אדומה · קיר שמאל', table: 'container_rows', cellsTable: 'container_cells', scope: { col: 'wall', val: 'red-left' },
    cells: { 1:'אחרי המידוף', 2:'מדפים 1 · עליון', 3:'מדפים 1 · אמצע', 4:'מדפים 1 · רצפה', 5:'מדפים 2 · עליון', 6:'מדפים 2 · אמצע', 7:'מדפים 2 · רצפה', 8:'מדרגות (כניסה)', 9:'כניסה · רצפה' } },
  { id: 'red-right', label: 'מכולה אדומה · קיר ימין', table: 'container_rows', cellsTable: 'container_cells', scope: { col: 'wall', val: 'red-right' },
    cells: { 1:'כניסה', 2:'מדפים 1 · עליון', 3:'מדפים 1 · אמצע', 4:'מדפים 1 · רצפה', 5:'מדפים 2 · עליון', 6:'מדפים 2 · אמצע', 7:'מדפים 2 · רצפה', 8:'אחרי המידוף' } },
  { id: 'red-back',  label: 'מכולה אדומה · קיר אחורי', table: 'container_rows', cellsTable: 'container_cells', scope: { col: 'wall', val: 'red-back' },
    cells: { 1:'קיר אחורי' } },
  { id: 'blue',      label: 'מכולה כחולה', table: 'container_rows', cellsTable: 'container_cells', scope: { col: 'wall', val: 'blue' },
    cells: { 1:'ימין', 2:'באמצע, בסוף', 3:'שמאל' } },
]
export const BOARD_IDS = BOARDS.map(b => b.id)
// שאילתה מסוננת לפי scope (אם יש) — להפעיל אחרי .select()/.update()/.delete()
export const scoped = (q, b) => (b.scope ? q.eq(b.scope.col, b.scope.val) : q)
export const withScope = (b, obj) => (b.scope ? { ...obj, [b.scope.col]: b.scope.val } : obj)
export const boardOf = id => BOARDS.find(b => b.id === id)
export function cellKeyOf(board, cellLabel) {
  const want = nn(cellLabel).toUpperCase()
  if (/^\d+$/.test(want) && board.cells[Number(want)] && board.scope) return Number(want) // במכולות מותר גם מספר תא
  const hit = Object.entries(board.cells).find(([, lbl]) => lbl.toUpperCase() === want || (want.startsWith('מעל') && lbl.startsWith('מעל')))
    || Object.entries(board.cells).find(([, lbl]) => lc(lbl).includes(lc(cellLabel)))
  return hit ? Number(hit[0]) : null
}

export function text(s) { return { content: [{ type: 'text', text: s }] } }
export function err(s) { return { content: [{ type: 'text', text: 'שגיאה: ' + s }], isError: true } }
export const dry = s => text('🧪 הרצה יבשה (dry_run) — שום דבר לא השתנה.\nמה היה קורה:\n' + s)

// ---------- יומן פעולות ----------
// כל שינוי דרך המחבר נרשם ב-activity_log עם source='claude'
export async function logActivity(sb, { tool, action, entity_type, entity_id, summary, details }) {
  try {
    await sb.from('activity_log').insert({
      source: 'claude', actor: 'Claude (MCP)', tool, action, entity_type,
      entity_id: entity_id ? String(entity_id) : null, summary, details: details || null,
    })
  } catch (e) { /* היומן לא חוסם את הפעולה */ }
}

// ---------- איתור ישויות ----------
export async function findCalendarEvent(sb, { event_id, title, date }) {
  if (event_id) {
    const { data, error } = await sb.from('events').select('*').eq('id', event_id).maybeSingle()
    if (error) throw new Error(error.message)
    return data ? { one: data, many: [] } : { one: null, many: [] }
  }
  let q = sb.from('events').select('*').is('deleted_at', null).order('date')
  if (date) q = q.eq('date', date)
  if (title) q = q.ilike('title', `%${nn(title)}%`)
  const { data, error } = await q.limit(20)
  if (error) throw new Error(error.message)
  const rows = data || []
  const exact = rows.filter(r => lc(r.title) === lc(title))
  const pick = exact.length === 1 ? exact : rows
  return pick.length === 1 ? { one: pick[0], many: [] } : { one: null, many: rows }
}

export async function findProductionEvent(sb, { production_event_id, event_name, date, dept }) {
  const D = deptOf(dept)
  if (production_event_id) {
    const { data, error } = await sb.from(D.events).select('*').eq('id', production_event_id).maybeSingle()
    if (error) throw new Error(error.message)
    return data ? { one: data, many: [] } : { one: null, many: [] }
  }
  let q = sb.from(D.events).select('*').is('deleted_at', null).order('date')
  if (date) q = q.eq('date', date)
  if (event_name) q = q.ilike('event_name', `%${nn(event_name)}%`)
  const { data, error } = await q.limit(20)
  if (error) throw new Error(error.message)
  const rows = data || []
  const exact = rows.filter(r => lc(r.event_name) === lc(event_name))
  const pick = exact.length === 1 ? exact : rows
  return pick.length === 1 ? { one: pick[0], many: [] } : { one: null, many: rows }
}

export const describeEvent = e => `${e.title || e.event_name} — ${fmt(e.date)}${e.venue ? ' · ' + e.venue : ''} [${e.id}]`
export const ambiguous = (what, rows, label) => err(`${what}: נמצאו ${rows.length} התאמות, צריך לדייק (אפשר לתת תאריך או מזהה):\n` + rows.map(r => '  • ' + describeEvent({ ...r, title: r[label] })).join('\n'))
export const notFound = what => err(`${what}: לא נמצא.`)
