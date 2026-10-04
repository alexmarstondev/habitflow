import { ArrowLeft } from 'lucide-react'

export function Closing({ onEnter }: { onEnter: () => void }) {
  return (
    <section className="lh-closing">
      <span className="lh-kicker">START TODAY</span>
      <h2>دفتر امروزت منتظرت است.</h2>
      <p>با ایمیل، گوگل یا تلگرام وارد شو — چند ثانیه بیشتر طول نمی‌کشد.</p>
      <div className="lh-actions lh-actions--center">
        <button className="lh-cta" onClick={onEnter}>شروع رایگان <ArrowLeft size={16} /></button>
        <button className="lh-cta lh-cta--ghost" onClick={onEnter}>ورود به حساب</button>
      </div>
    </section>
  )
}
