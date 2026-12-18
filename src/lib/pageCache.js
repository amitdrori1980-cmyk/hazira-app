// HAZIRA-PAGECACHE-V1
// מטמון זיכרון קצר לדפים: "הצג מיד את מה שנטען בפעם הקודמת, ורענן ברקע".
// נשמר רק בזיכרון של הטאב (נמחק ברענון דף), כך שאין סיכון לנתונים ישנים לאורך זמן.
const store = new Map()

export function getCached(key) {
  const hit = store.get(key)
  return hit ? hit.value : undefined
}

export function setCached(key, value) {
  store.set(key, { value, at: Date.now() })
  return value
}

export function clearCached(prefix) {
  for (const k of [...store.keys()]) if (!prefix || k.startsWith(prefix)) store.delete(k)
}

// מריץ את כל השאילתות במקביל ומחזיר מערך תוצאות; שומר תחת key
export async function loadParallel(key, thunks) {
  const results = await Promise.all(thunks.map(t => t()))
  return setCached(key, results)
}
