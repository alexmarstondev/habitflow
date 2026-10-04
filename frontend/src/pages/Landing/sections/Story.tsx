import { Apple, ListChecks, Repeat, Timer, TrendingUp, Trophy } from 'lucide-react'
import { LandingHead } from './Head'

const pains = [
  { title: 'عادت‌ها در ذهن می‌مانند', body: 'وقتی چیزی ثبت نشود، استمرار هم دیده نمی‌شود. زنترا هر روز را صفر و یک می‌کند.' },
  { title: 'ابزارهای پراکنده خسته‌کننده‌اند', body: 'یک دفتر برای عادت، تمرکز، تغذیه و گزارش روزانه — به‌جای پنج اپلیکیشن نیمه‌کاره.' },
  { title: 'پیشرفت نامرئی است', body: 'روند، استریک و نقشهٔ فعالیت، کوچک‌ترین قدم‌هایت را به یک منحنی قابل‌خواندن تبدیل می‌کنند.' },
]

const tools = [
  { icon: Repeat, title: 'عادت‌ها', body: 'ریتم روزانه با استریک، یخ شکستن و آیکون و رنگ دلخواه.' },
  { icon: ListChecks, title: 'چک‌لیست', body: 'کارهای امروز در یک فهرست کوتاه؛ تیک بزن و رد شو.' },
  { icon: Timer, title: 'تمرکز', body: 'تایمر فوکوس با گزارش دقیقه‌ها و اتصال به عادت‌ها.' },
  { icon: Apple, title: 'کالری‌شمار', body: 'وعده‌ها، درشت‌مغذی‌ها و هدف روزانه — بدون محاسبهٔ دستی.' },
  { icon: TrendingUp, title: 'پیشرفت و تحلیل', body: 'روند هفتگی، تاریخچه و تحلیل‌هایی که از دادهٔ خودت ساخته می‌شوند.' },
  { icon: Trophy, title: 'اجتماع و چالش', body: 'گروه‌ها، جدول امتیاز و چالش‌های هفتگی برای همراهی بیشتر.' },
]

export function Story() {
  return (
    <>
      <section className="lh-section">
        <LandingHead kicker="WHY ZENTRA" title="یک دفتر، نه ده تا اپلیکیشن"
          sub="زنترا از یک ایدهٔ ساده شروع می‌شود: همه‌چیزِ یک روز خوب باید در یک صفحه کنار هم بنشیند." />
        <div className="lh-pains">
          {pains.map((pain) => (
            <article key={pain.title} className="lh-card">
              <b>{pain.title}</b>
              <p>{pain.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="lh-section" id="tools">
        <LandingHead kicker="EVERYDAY TOOLS" title="ابزارهای روز، کنار هم"
          sub="هر بخش واقعی و کاربردی است؛ همان چیزی که درون برنامه پیدا می‌کنی، همین‌جاست." />
        <div className="lh-tools">
          {tools.map(({ icon: Icon, title, body }) => (
            <article key={title} className="lh-card lh-tool">
              <span className="lh-tool__icon"><Icon size={18} /></span>
              <b>{title}</b>
              <p>{body}</p>
            </article>
          ))}
        </div>
      </section>
    </>
  )
}
