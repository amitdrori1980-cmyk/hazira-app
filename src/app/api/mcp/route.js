// HAZIRA-MCP-SERVER-V2
// שרת MCP של הזירה — מאפשר ל-Claude (מחבר מותאם אישית) לקרוא ולעדכן נתונים.
// הזדהות: Authorization: Bearer <HAZIRA_MCP_KEY>.
// כלי קריאה: _lib/read.js (readOnlyHint:true). כלי כתיבה: _lib/write.js (dry_run, יומן פעולות).
import { createMcpHandler } from 'mcp-handler'
import { registerReadTools } from './_lib/read'
import { registerWriteTools } from './_lib/write'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const handler = createMcpHandler((server) => {
  registerReadTools(server)
  registerWriteTools(server)
}, {
  serverInfo: { name: 'hazira', version: '2.0.0' },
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
