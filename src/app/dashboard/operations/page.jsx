'use client'
// HAZIRA-OPS-BOARD-V1
// מחלקת תפעול = אותו לוח של הפקה טכנית (אירועים + צוות + סטטוסים + לינקי בדיקה), על טבלאות נפרדות (ops_events / ops_people)
import { useRef } from 'react'
import ProductionInquiries from '../production/InquiriesBoard'
import { OPS_CFG } from '../production/shared'

export default function OperationsPage() {
  const rootRef = useRef(null)
  function scrollToTop() {
    let el = rootRef.current
    while (el && el !== document.body && el !== document.documentElement) {
      const oy = getComputedStyle(el).overflowY
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 5) { el.scrollTo({ top: 0, behavior: 'smooth' }); return }
      el = el.parentElement
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  return (
    <div ref={rootRef} className="overflow-x-hidden max-w-full">
      <div className="mb-4" dir="rtl">
        <h1 className="text-xl font-bold text-[#E0197D]">מחלקת תפעול</h1>
        <p className="text-[13px] text-gray-400 mt-0.5">שיבוץ צוות התפעול לאירועים — עובד בדיוק כמו הפקה טכנית</p>
      </div>
      <ProductionInquiries cfg={OPS_CFG} />
      <button onClick={scrollToTop} title="חזרה לראש העמוד"
        className="fixed bottom-6 left-6 z-50 w-12 h-12 rounded-full bg-[#E0197D] text-white shadow-lg hover:bg-[#A0106A] flex items-center justify-center no-print">
        <i className="ti ti-arrow-up" style={{ fontSize: 22 }} />
      </button>
    </div>
  )
}
