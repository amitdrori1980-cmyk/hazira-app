// HAZIRA-MCP-COMMON-V1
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
export const VENUES = ['אולם 1','אולם 2','אולם 3','אולם 4','אולם 5','תיאטרון הבית','דירה']

export const BOARDS = [
  { id: 'japan', label: 'יפן',  table: 'japan_rows', cellsTable: 'japan_cells', cells: { 1:'1',2:'2',3:'3',4:'4',5:'5',6:'6',7:'7',8:'8',9:'9' } },
  { id: 'aya',   label: 'איה',  table: 'aya_rows',   cellsTable: 'aya_cells',   cells: { 1:'A',2:'B',3:'C',4:'D',5:'E',6:'F',7:'G',8:'H' } },
  { id: 'napa',  label: 'נאפה', table: 'napa_rows',  cellsTable: 'napa_cells',  cells: { 1:'J',2:'K',3:'L',4:'M',5:'N',6:'O',7:'P',8:'מעל הנאפה' } },
]
export const boardOf = id => BOARDS.find(b => b.id === id)
export function cellKeyOf(board, cellLabel) {
  const want = nn(cellLabel).toUpperCase()
  const hit = Object.entries(board.cells).find(([, lbl]) => lbl.toUpperCase() === want || (want.startsWith('מעל') && lbl.startsWith('מעל')))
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

export async function findProductionEvent(sb, { production_event_id, event_name, date }) {
  if (production_event_id) {
    const { data, error } = await sb.from('production_events').select('*').eq('id', production_event_id).maybeSingle()
    if (error) throw new Error(error.message)
    return data ? { one: data, many: [] } : { one: null, many: [] }
  }
  let q = sb.from('production_events').select('*').is('deleted_at', null).order('date')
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
