// HAZIRA-SESSION-V1
// משתמש + פרופיל פעם אחת לכל הטאב, בלי בקשת רשת לכל דף.
// auth.getSession() קורא מהאחסון המקומי (0 רשת); הפרופיל נשלף פעם אחת ונשמר.
import { supabase } from '@/lib/supabase'

let userCache = null          // { id, email, ... }
let profilePromise = null     // Promise<profile|null>
let profileForUserId = null

export async function getSessionUser() {
  if (userCache) return userCache
  const { data } = await supabase.auth.getSession()
  userCache = data?.session?.user || null
  return userCache
}

export async function getProfile() {
  const user = await getSessionUser()
  if (!user) return null
  if (!profilePromise || profileForUserId !== user.id) {
    profileForUserId = user.id
    profilePromise = supabase.from('profiles').select('*').eq('id', user.id).single().then(({ data }) => data || null)
  }
  return profilePromise
}

// לקריאה אחרי שינוי פרופיל (למשל שינוי שם) כדי שהדפים ייקחו גרסה טרייה
export function invalidateProfile() { profilePromise = null; profileForUserId = null }

// מאזין פעם אחת: בהתנתקות/החלפת משתמש — מנקים
if (typeof window !== 'undefined') {
  supabase.auth.onAuthStateChange((event, session) => {
    const uid = session?.user?.id || null
    if (event === 'SIGNED_OUT' || uid !== (userCache?.id || null)) { userCache = session?.user || null; invalidateProfile() }
  })
}
