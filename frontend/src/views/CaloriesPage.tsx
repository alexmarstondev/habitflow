import { Apple, Bell, Check, Utensils } from 'lucide-react'
import './CaloriesPage.css'

export default function CaloriesPage() {
  return <div className="page-view calories-page">
    <header className="page-header">
      <div><span className="section-label">NUTRITION TRACKER</span><h1>کالری <em>شمار</em></h1></div>
      <Apple className="calories-hero-icon" size={32} />
    </header>
    <section className="calories-coming">
      <div className="calories-icon"><Utensils size={26} /></div>
      <span className="section-label">COMING SOON</span>
      <h2>به‌زودی، سوخت روزانه‌ات را هم می‌بینی</h2>
      <p>کالری‌شمار زنترا در حال ساخته. به‌زودی ثبت وعده‌ها، هدف روزانه و گزارش سادهٔ تغذیه را اضافه می‌کنیم.</p>
      <div className="calories-points"><span><Check size={14} /> ثبت سریع وعده‌ها</span><span><Check size={14} /> هدف شخصی روزانه</span><span><Bell size={14} /> یادآور هوشمند</span></div>
    </section>
  </div>
}
