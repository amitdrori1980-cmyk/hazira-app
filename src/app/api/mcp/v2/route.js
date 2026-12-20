// HAZIRA-MCP-SERVER-V2-ALIAS-V2
// כתובת חלופית לאותו שרת MCP: /api/mcp/v2 — אותם כלים, אותו מפתח.
// קיימת כדי לאפשר "כתובת חדשה" למחבר של Claude כשרשימת הכלים שלו נתקעת במטמון.
export { GET, POST, DELETE } from '../route'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60
