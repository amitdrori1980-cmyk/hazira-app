// HAZIRA-MCP-SERVER-V3
// שרת MCP של הזירה — מאפשר ל-Claude (מחבר מותאם אישית) לקרוא ולעדכן נתונים.
// הזדהות: Authorization: Bearer <HAZIRA_MCP_KEY>.
// כלי קריאה: _lib/read.js (readOnlyHint:true). כלי כתיבה: _lib/write.js (dry_run, יומן פעולות).
import { createMcpHandler } from 'mcp-handler'
import { registerReadTools } from './_lib/read'
import { registerWriteTools } from './_lib/write'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

// מחלקת תפעול: לכל כלי שמקבל dept נרשם גם כלי-אח בשם מפורש (ops_*) שעובד תמיד על טבלאות התפעול,
// כדי שהפעולות יופיעו ברשימת הכלים של המחבר בשם ברור ולא רק כפרמטר.
const OPS_TOOLS = {
  create_production_event: ['create_ops_event', 'יצירת כרטיס אירוע במחלקת תפעול (ייבוא מהיומן)', 'מייבא אירוע מהיומן למחלקת תפעול (כמו "ייבא מהיומן" במסך התפעול). חובה שהאירוע יהיה קיים ביומן.'],
  assign_crew: ['assign_ops_crew', 'שיבוץ איש צוות תפעול לאירוע', 'משבץ אדם לכרטיס אירוע במחלקת תפעול (משבצת פנויה ראשונה, או משבצת שצוינה). לא שולח הודעה.'],
  update_crew_status: ['update_ops_crew_status', 'עדכון סטטוס איש צוות תפעול', 'מעדכן סטטוס (לא נבדק/מוכן לבדיקה/נשלח/אישר/לא יכול/דורש בירור) של אדם המשובץ לכרטיס במחלקת תפעול.'],
  delete_crew_assignment: ['delete_ops_crew_assignment', 'הסרת שיבוץ צוות תפעול', 'מסיר אדם מכרטיס אירוע במחלקת תפעול.'],
  upcoming_events: ['ops_upcoming_events', 'אירועים קרובים — מחלקת תפעול', 'רשימת אירועים מהיומן בטווח תאריכים, כולל צוות התפעול המשובץ וסטטוס האישור של כל אחד. מחזיר מזהי כרטיסי תפעול.'],
  event_crew: ['ops_event_crew', 'צוות תפעול של אירוע', 'הצוות המשובץ לאירוע במחלקת תפעול, עם סטטוס ומספר משבצת לכל אדם.'],
  pending_confirmations: ['ops_pending_confirmations', 'ממתינים לאישור — מחלקת תפעול', 'אנשי צוות תפעול שעדיין לא אישרו לאירועים בטווח תאריכים, מקובצים לפי אירוע.'],
  person_schedule: ['ops_person_schedule', 'לו"ז אדם — מחלקת תפעול', 'כל השיבוצים של אדם במחלקת תפעול בטווח תאריכים.'],
}
function withOps(server) {
  return {
    registerTool(name, cfg, fn) {
      server.registerTool(name, cfg, fn)
      const o = OPS_TOOLS[name]
      if (!o || !cfg.inputSchema?.omit) return
      const [opsName, title, description] = o
      server.registerTool(opsName, { ...cfg, title, description, inputSchema: cfg.inputSchema.omit({ dept: true }) },
        (args, extra) => fn({ ...(args || {}), dept: 'ops' }, extra))
    },
  }
}

const handler = createMcpHandler((server) => {
  const s = withOps(server)
  registerReadTools(s)
  registerWriteTools(s)
}, {
  serverInfo: { name: 'hazira', version: '2.1.0' },
})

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
