// HAZIRA-PROD-SHARED-V1
// עזרים משותפים להפקה טכנית ולמחלקת תפעול (אותו לוח, טבלאות שונות)
export const HE_MONTHS = ['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר']
export function fmtDate(ds) {
  if (!ds) return ''
  const [y,m,d] = ds.split('-').map(Number)
  return `${d} ${HE_MONTHS[m-1]} ${y}`
}

export const STATUSES = [
  { value: 'white',  label: 'לא נבדק',    bg: 'bg-white',       text: 'text-gray-600',   ring: 'ring-gray-300',   dot: '#e5e7eb' },
  { value: 'green',  label: 'מוכן לבדיקה', bg: 'bg-green-100',   text: 'text-green-900',  ring: 'ring-green-400',  dot: '#22c55e' },
  { value: 'teal',   label: 'נשלח, ממתין', bg: 'bg-teal-100',    text: 'text-teal-900',   ring: 'ring-teal-400',   dot: '#14b8a6' },
  { value: 'yellow', label: 'אישר',        bg: 'bg-yellow-100',  text: 'text-yellow-900', ring: 'ring-yellow-400', dot: '#eab308' },
  { value: 'red',    label: 'לא יכול',     bg: 'bg-red-100',     text: 'text-red-900',    ring: 'ring-red-400',    dot: '#ef4444' },
  { value: 'purple', label: 'דורש בירור',  bg: 'bg-purple-100',  text: 'text-purple-900', ring: 'ring-purple-400', dot: '#a855f7' },
]
export const getStatus = v => STATUSES.find(s => s.value === v) || STATUSES[0]
export const DAYS   = ['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת']
// חישוב יום-בשבוע חסין-timezone: פירוק YYYY-MM-DD לרכיבים (זמן מקומי), לא new Date(str) שמפרש כ-UTC
export function heDayName(ds){ if(!ds) return ''; const [y,m,d]=String(ds).split('-').map(Number); if(!y||!m||!d) return ''; return DAYS[new Date(y,m-1,d).getDay()] }
export const VENUES = ['אולם 1','אולם 2','אולם 3','אולם 4','אולם 5','תיאטרון הבית','דירה']
export const SLOTS  = 14
export function emptySlots() {
  return Array.from({length: SLOTS}, (_, i) => ({ slot: i, name: '', status: 'white', note: '' }))
}

// הגדרות לוח: הפקה טכנית (ברירת מחדל) ומחלקת תפעול — אותו קומפוננט, טבלאות ושם שונים
export const PROD_CFG = { id: 'production', label: 'הפקה טכנית', eventsTable: 'production_events', peopleTable: 'production_people', dept: 'production' }
export const OPS_CFG  = { id: 'ops', label: 'מחלקת תפעול', eventsTable: 'ops_events', peopleTable: 'ops_people', dept: 'ops' }
