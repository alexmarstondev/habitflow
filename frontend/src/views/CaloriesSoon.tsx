import { Apple } from 'lucide-react'
import { EmptyState } from '../components/ui/EmptyState'

/**
 * Calories ships as a placeholder: the tracker itself is not ready to be
 * presented as a finished feature, so the destination stays visible in the
 * navigation and says so plainly instead of opening a half-built screen.
 */
export default function CaloriesSoon() {
  return <div className="page-view">
    <header className="page-header">
      <div>
        <span className="section-label">NUTRITION — COMING SOON</span>
        <h1>کالری‌شمار <em>به‌زودی</em></h1>
      </div>
      <i className="chip-soon">در دست ساخت</i>
    </header>
    <EmptyState
      icon={<Apple size={26} />}
      title="شمارش کالری هنوز آماده نیست"
      description="ثبت غذا، ماکروها و گزارش تغذیه در حال ساخته شدن است؛ تا آن زمان همه‌چیز از همین‌جا دنبال می‌شود."
    />
  </div>
}
