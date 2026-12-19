import { useEffect, useMemo, useState } from 'react'
import { Apple, ChevronDown, ChevronRight, Coffee, Minus, Moon, Pencil, Plus, ScanBarcode, Search, Sparkles, Star, Sun, Trash2, X } from 'lucide-react'
import {
  addNutritionEntry, createNutritionCustomFood, deleteNutritionEntry, getNutritionDay, getNutritionFoods,
  getNutritionProfile, logWater, saveNutritionProfile, setNutritionFavorite,
  updateNutritionEntry, updateNutritionTargets, type FoodResult, type NutritionDay, type NutritionEntry,
  type NutritionProfile, type NutritionTargets,
} from '../api'
import { Select } from '../components/ui/Select'
import { DateField } from '../components/ui/DateField'
import { macroInsight } from '../lib/macroInsight'
import { Button } from '../components/ui/Button'
import { Badge } from '../components/ui/Badge'
import { ErrorState } from '../components/ui/ErrorState'
import { PageSkeleton } from '../components/ui/PageSkeleton'
import { Modal } from '../components/ui/Modal'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { Toast } from '../components/ui/Toast'
import { FoodBarcodeModal } from '../components/FoodBarcodeModal'
import { NutritionOnboarding } from '../components/calories/NutritionOnboarding'
import { RingChart } from '../components/ui/charts/ring-chart'
import { Ring } from '../components/ui/charts/ring'
import './CaloriesPage.css'
import { PERSIAN_LATN, parseDay, parseFaDigits, percentOf, toFaDigits } from '../lib/format'
import { useCountThrough } from '../lib/motion/anime'

const meals: { key: NutritionEntry['meal']; label: string; icon: typeof Coffee }[] = [
  { key: 'breakfast', label: 'صبحانه', icon: Coffee },
  { key: 'lunch', label: 'ناهار', icon: Sun },
  { key: 'dinner', label: 'شام', icon: Moon },
  { key: 'snack', label: 'میان‌وعده', icon: Apple },
]

const unitLabels: Record<string, string> = {
  g: 'گرم', kg: 'کیلو', tablespoon: 'قاشق غذاخوری', teaspoon: 'قاشق چای‌خوری',
  cup: 'فنجان', glass: 'لیوان', plate: 'بشقاب', hand: 'کف دست', piece: 'عدد', slice: 'برش', bowl: 'کاسه',
}

function faNumber(value: number): string {
  return value.toLocaleString(PERSIAN_LATN, { maximumFractionDigits: 1 })
}



function defaultMeal(): NutritionEntry['meal'] {
  const hour = new Date().getHours()
  if (hour < 11) return 'breakfast'
  if (hour < 16) return 'lunch'
  if (hour < 21) return 'dinner'
  return 'snack'
}

function localDateKey(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export default function CaloriesPage() {
  const [day, setDay] = useState<NutritionDay | null>(null)
  const [foods, setFoods] = useState<FoodResult[]>([])
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<FoodResult | null>(null)
  const [meal, setMeal] = useState<NutritionEntry['meal']>(defaultMeal)
  const [quantity, setQuantity] = useState('1')
  const [unit, setUnit] = useState('g')
  const [editing, setEditing] = useState<NutritionEntry | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [waterBusy, setWaterBusy] = useState(false)
  const [error, setError] = useState('')
  const [targetsOpen, setTargetsOpen] = useState(false)
  const [targets, setTargets] = useState<NutritionTargets | null>(null)
  const [selectedDate, setSelectedDate] = useState('')
  const [foodFilter, setFoodFilter] = useState<'all' | 'favorites' | 'recent'>('all')
  const [openMeals, setOpenMeals] = useState<Record<NutritionEntry['meal'], boolean>>({ breakfast: true, lunch: true, dinner: true, snack: true })
  const [customOpen, setCustomOpen] = useState(false)
  const [barcodeOpen, setBarcodeOpen] = useState(false)
  const [customFood, setCustomFood] = useState({ name: '', category: 'غذای سفارشی', calories: 0, protein: 0, carbs: 0, fat: 0 })
  const [profile, setProfile] = useState<NutritionProfile | null | undefined>(undefined)
  const [profileBusy, setProfileBusy] = useState(false)

  async function loadDay(date?: string) {
    const data = await getNutritionDay(date)
    setDay(data)
    setSelectedDate(data.date)
    setTargets(data.targets)
  }

  useEffect(() => {
    let active = true
    Promise.all([getNutritionDay(), getNutritionFoods('', 50), getNutritionProfile()])
      .then(([nextDay, nextFoods, nextProfile]) => {
        if (!active) return
        setDay(nextDay)
        setTargets(nextDay.targets)
        setFoods(nextFoods.foods)
        setProfile(nextProfile.profile ? {
          currentWeightKg: nextProfile.profile.weight_kg,
          targetWeightKg: nextProfile.profile.target_weight_kg,
          heightCm: nextProfile.profile.height_cm,
          age: nextProfile.profile.age,
          sex: nextProfile.profile.sex,
          activityLevel: nextProfile.profile.activity_level,
          goal: nextProfile.profile.goal,
          targetCalories: nextProfile.profile.target_calories,
        } : null)
        setSelected((current) => current ?? nextFoods.foods[0] ?? null)
      })
      .catch(() => { if (active) setError('داده‌های تغذیه در دسترس نیست. دوباره تلاش کن.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      getNutritionFoods(query, 50).then((data) => setFoods(data.foods)).catch(() => undefined)
    }, 180)
    return () => window.clearTimeout(timer)
  }, [query])

  const selectedEntry = useMemo(() => selected, [selected])
  const visibleFoods = useMemo(() => foods.filter((food) => {
    if (foodFilter === 'favorites') return food.favorite
    if (foodFilter === 'recent') return day?.recent.includes(food.id) ?? false
    return true
  }), [day?.recent, foodFilter, foods])
  const remaining = day?.remaining.calories ?? 0
  const consumed = day?.totals.calories ?? 0
  const target = day?.targets.calories ?? 0
  const macroRead = macroInsight(day)
  // Number.isFinite, not a plain read: a payload from before the water field
  // existed must render 0, not NaN.
  const waterMl = day && Number.isFinite(day.water_ml) ? day.water_ml : 0

  // Ring centre and macro numbers tick through on day change / new entry
  // (the ring arc and the macro bars are chart/CSS-owned).
  useCountThrough(day ? Math.max(remaining, 0) : null, '.nutrition-ring-center b',
    (v) => faNumber(Math.round(v)))
  useCountThrough(day ? day.totals.protein : null, '.macro-strip > div:nth-child(1) .macro-num',
    (v) => faNumber(Math.round(v)))
  useCountThrough(day ? day.totals.carbs : null, '.macro-strip > div:nth-child(2) .macro-num',
    (v) => faNumber(Math.round(v)))
  useCountThrough(day ? day.totals.fat : null, '.macro-strip > div:nth-child(3) .macro-num',
    (v) => faNumber(Math.round(v)))

  function chooseFood(food: FoodResult) {
    setSelected(food)
    setUnit(food.unit)
    setQuantity('1')
  }

  /** Spec 9.7.3: every meal section owns an "add food" action. */
  function addForMeal(mealKey: NutritionEntry['meal']) {
    setMeal(mealKey)
    const input = document.querySelector<HTMLInputElement>('.food-search input')
    input?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    input?.focus()
  }

  /** Water: a per-day millilitre counter — quick adds, one correction step. */
  async function addWater(ml: number) {
    if (waterBusy || !day) return
    setWaterBusy(true)
    try {
      const result = await logWater(ml, day.date)
      setDay({ ...day, water_ml: result.water_ml })
      setError('')
    } catch {
      setError('ثبت آب انجام نشد. دوباره تلاش کن.')
    } finally {
      setWaterBusy(false)
    }
  }

  async function addFood() {
    if (!selected || busy) return
    const amount = Number(quantity.replace(',', '.'))
    if (!Number.isFinite(amount) || amount <= 0 || amount > 50) {
      setError('مقدار باید بین 0.1 و 50 باشد.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await addNutritionEntry({ food_id: selected.id, meal, quantity: amount, unit, date: day?.date })
      await loadDay(selectedDate || undefined)
      setQuery('')
    } catch {
      setError('ثبت غذا انجام نشد. دوباره تلاش کن.')
    } finally {
      setBusy(false)
    }
  }

  async function removeEntry(entry: NutritionEntry) {
    if (busy) return
    setBusy(true)
    try {
      await deleteNutritionEntry(entry.id)
      await loadDay(selectedDate || undefined)
    } catch {
      setError('حذف ثبت غذا انجام نشد.')
    } finally {
      setBusy(false)
    }
  }

  async function saveEdit() {
    if (!editing || busy) return
    const amount = Number(editing.quantity)
    if (!Number.isFinite(amount) || amount <= 0 || amount > 50) {
      setError('مقدار باید بین 0.1 و 50 باشد.')
      return
    }
    setBusy(true)
    try {
      await updateNutritionEntry(editing.id, { quantity: amount, unit: editing.unit })
      setEditing(null)
      await loadDay(selectedDate || undefined)
    } catch {
      setError('ویرایش ثبت غذا انجام نشد.')
    } finally {
      setBusy(false)
    }
  }

  async function toggleFavorite(food: FoodResult) {
    const next = !food.favorite
    setFoods((current) => current.map((item) => item.id === food.id ? { ...item, favorite: next } : item))
    try {
      await setNutritionFavorite(food.id, next)
    } catch {
      setFoods((current) => current.map((item) => item.id === food.id ? { ...item, favorite: food.favorite } : item))
    }
  }

  async function saveTargets() {
    if (!targets || busy) return
    setBusy(true)
    try {
      const response = await updateNutritionTargets(targets)
      setTargets(response.targets)
      setTargetsOpen(false)
      await loadDay(selectedDate || undefined)
    } catch {
      setError('ذخیره هدف‌ها انجام نشد.')
    } finally {
      setBusy(false)
    }
  }

  async function navigateDay(offset: number) {
    if (!day) return
    const date = parseDay(day.date)
    date.setDate(date.getDate() + offset)
    const nextDate = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    if (nextDate > localDateKey()) return
    setError('')
    setLoading(true)
    try { await loadDay(nextDate) } catch { setError('گزارش این روز در دسترس نیست.') } finally { setLoading(false) }
  }

  async function chooseDate(value: string) {
    if (!value || value > localDateKey()) return
    setError('')
    setLoading(true)
    try { await loadDay(value) } catch { setError('گزارش این روز در دسترس نیست.') } finally { setLoading(false) }
  }

  /** Barcode lookup → saved to the user's foods → selected (1 × 100 g default). */
  function pickBarcodeFood(food: FoodResult) {
    chooseFood(food)
    setFoods((current) => [food, ...current.filter((item) => item.id !== food.id)])
    setBarcodeOpen(false)
  }

  /** Barcode miss / missing values → the custom-food modal, optionally with the real name. */
  function quickAddFromBarcode(prefill: { name: string }) {
    setBarcodeOpen(false)
    setCustomFood({ name: prefill.name.slice(0, 80), category: 'بارکد', calories: 0, protein: 0, carbs: 0, fat: 0 })
    setCustomOpen(true)
  }

  async function saveCustomFood() {
    if (busy || !customFood.name.trim()) return
    setBusy(true)
    setError('')
    try {
      const response = await createNutritionCustomFood({
        ...customFood,
        name: customFood.name.trim(),
        calories: Number(customFood.calories) || 0,
        protein: Number(customFood.protein) || 0,
        carbs: Number(customFood.carbs) || 0,
        fat: Number(customFood.fat) || 0,
      })
      setFoods((current) => [response.food, ...current.filter((food) => food.id !== response.food.id)])
      setSelected(response.food)
      setUnit(response.food.unit)
      setCustomOpen(false)
      setCustomFood({ name: '', category: 'غذای سفارشی', calories: 0, protein: 0, carbs: 0, fat: 0 })
    } catch {
      setError('ثبت غذای سفارشی انجام نشد.')
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <PageSkeleton title cards={3} className="nutrition-skeleton" />
  if (error && !day) return <ErrorState title="تغذیه در دسترس نیست" message={error} icon={<Sparkles size={24} />}
    action={<Button variant="primary" onClick={() => window.location.reload()}>تلاش دوباره</Button>} />
  if (!day) return null

  // Empty-state gate: without a nutrition profile the onboarding wizard IS the
  // screen (Section 9.7.2), not a banner on top of a half-working page.
  if (profile === null) return <div className="page-view nutrition-page">
    <NutritionOnboarding busy={profileBusy} onSave={async (next) => {
      setProfileBusy(true)
      try {
        await saveNutritionProfile(next)
        await loadDay(selectedDate || undefined)
        const fresh = await getNutritionProfile()
        setProfile(fresh.profile ? { ...next, targetCalories: fresh.profile.target_calories } : next)      } finally { setProfileBusy(false) }
    }} />
  </div>

  return <div className="page-view nutrition-page">
     <header className="page-header nutrition-header">
        <div><span className="section-label">NUTRITION</span> <Badge tone="accent" className="nutrition-beta">Beta</Badge><h1>سفرهٔ <em>{day.date === localDateKey() ? 'امروز' : toFaDigits(day.date)}</em></h1><p className="page-sub">ثبت سریع غذای ایرانی، بدون محاسبه‌های پیچیده.</p></div>
        <div className="nutrition-header-actions"><div className="nutrition-date-nav"><button onClick={() => void navigateDay(-1)} aria-label="روز قبل"><ChevronRight size={16} /></button><DateField className="nutrition-date-field" value={day.date} max={localDateKey()} onChange={(value) => void chooseDate(value)} /><button onClick={() => void navigateDay(1)} disabled={day.date >= localDateKey()} aria-label="روز بعد"><ChevronRight size={16} /></button></div><button className="btn secondary" onClick={() => setTargetsOpen((open) => !open)}><Sparkles size={16} /> هدف‌های امروز</button></div>
     </header>

    {error && <Toast tone="error" className="inline-toast" message={error} />}
    {targetsOpen && targets && <section className="nutrition-targets">
      <div><span className="section-label">DAILY TARGETS</span><b>هدف‌های تغذیه</b></div>
      {(['calories', 'protein', 'carbs', 'fat'] as const).map((key) => <label key={key}><span>{key === 'calories' ? 'کالری' : key === 'protein' ? 'پروتئین' : key === 'carbs' ? 'کربوهیدرات' : 'چربی'}</span><input inputMode="decimal" value={toFaDigits(targets[key])} onChange={(event) => setTargets({ ...targets, [key]: Number(parseFaDigits(event.target.value).replace(',', '.')) || 0 })} /></label>)}
      <button className="btn primary" onClick={() => void saveTargets()}>ذخیره هدف‌ها</button>
    </section>}

    <section className="nutrition-summary">
      <div className="nutrition-ring"><RingChart data={[{ label: 'مصرف', value: Math.max(consumed, 0), maxValue: Math.max(target, consumed, 1) }]} size={136} strokeWidth={11} animationDuration={700} className="bklit-chart nutrition-ring-chart"><Ring index={0} /></RingChart><div className="nutrition-ring-center"><b>{faNumber(Math.max(remaining, 0))}</b><small>کالری باقی‌مانده</small></div></div>
      <div className="nutrition-summary-copy"><span className="section-label">TODAY'S FUEL</span><h2>{remaining >= 0 ? `${faNumber(consumed)} کالری مصرف شده` : `${faNumber(Math.abs(remaining))} کالری عبور کرده‌ای`}</h2><p>{consumed === 0 ? 'اولین وعده‌ات را ثبت کن تا تصویر امروز شکل بگیرد.' : 'هدف امروز را با چند ثبت دقیق دنبال کن.'}</p>{macroRead && <p className="nutrition-macro-insight">{macroRead}</p>}</div>
      <div className="macro-strip">{(['protein', 'carbs', 'fat'] as const).map((key) => <div key={key}><span>{key === 'protein' ? 'پروتئین' : key === 'carbs' ? 'کربوهیدرات' : 'چربی'}</span><b><span className="macro-num">{faNumber(day.totals[key])}</span><small> / {faNumber(day.targets[key])} گرم</small></b>              <i><em style={{ width: `${percentOf(day.totals[key], day.targets[key])}%` }} /></i></div>)}</div>
    </section>

    <section className="nutrition-water">
      <div className="nutrition-water-copy"><span className="section-label">WATER</span><h2>آب امروز</h2>
        <b className="nutrition-water-total">{faNumber(Math.round(waterMl))}<small> میلی‌لیتر</small></b></div>
      <div className="nutrition-water-actions">
        <button type="button" className="btn ghost" disabled={waterBusy} onClick={() => void addWater(250)}><Plus size={14} /> 250 لیوان</button>
        <button type="button" className="btn ghost" disabled={waterBusy} onClick={() => void addWater(500)}><Plus size={14} /> 500 بطری</button>
        <button type="button" className="btn ghost" disabled={waterBusy || waterMl <= 0} onClick={() => void addWater(-250)}><Minus size={14} /> 250</button>
      </div>
    </section>

     <section className="nutrition-add">
        <div className="nutrition-add-head"><div><span className="section-label">QUICK ADD</span><h2>چی خوردی؟</h2></div><div className="nutrition-add-actions"><Button variant="ghost" onClick={() => setBarcodeOpen(true)} icon={<ScanBarcode size={14} />}>ثبت با بارکد</Button><Button variant="ghost" onClick={() => setCustomOpen(true)} icon={<Plus size={14} />}>غذای سفارشی</Button><SegmentedControl label="وعده" value={meal} onChange={setMeal} options={meals.map(({ key, label }) => ({ value: key, label }))} /></div></div>
        <div className="nutrition-food-filters"><SegmentedControl label="فیلتر غذاها" value={foodFilter} onChange={setFoodFilter} options={[{ value: 'all', label: 'همه' }, { value: 'favorites', label: 'محبوب‌ها' }, { value: 'recent', label: 'اخیر' }]} /></div>
      <div className="food-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="جستجوی فارسی؛ مثلاً قورمه، کباب یا ماست" aria-label="جستجوی غذا" /></div>
      {/* role="group" + buttons: listbox demanded option children, and the rows
          hold two controls each (select + favourite), so "option" could never be
          valid here. Lighthouse flagged the old markup with
          aria-required-children. */}
      <div className="food-results" role="group" aria-label="نتایج غذا">
         {visibleFoods.length === 0 && <div className="nutrition-no-result">{query ? 'غذایی با این نام پیدا نشد.' : foodFilter === 'favorites' ? 'هنوز غذای محبوبی نداری.' : foodFilter === 'recent' ? 'هنوز غذای اخیری ثبت نکردی.' : 'غذایی برای نمایش نیست.'}</div>}
          {visibleFoods.map((food) => <div key={food.id} className={`food-result ${selected?.id === food.id ? 'active' : ''}`}>
           <button type="button" className="food-result-select" onClick={() => chooseFood(food)}
             aria-current={selected?.id === food.id ? 'true' : undefined}>
             <span className="food-result-copy"><b>{food.name}</b><small>{food.category} · {food.portion}</small></span>
             <span className="food-result-macros"><b>{faNumber(food.calories)}</b><small>کالری</small></span>
           </button>
           <button type="button" className="food-favorite" aria-label={food.favorite ? 'حذف از علاقه‌مندی‌ها' : 'افزودن به علاقه‌مندی‌ها'} onClick={() => void toggleFavorite(food)}><Star size={16} fill={food.favorite ? 'currentColor' : 'none'} /></button>
         </div>)}
      </div>
      {selectedEntry && <div className="food-quantity"><div><span className="section-label">QUANTITY</span><b>{selectedEntry.name}</b></div><div className="quantity-control"><button onClick={() => setQuantity(String(Math.max(0.1, Number(quantity) - 1)))} aria-label="کمتر">−</button><input inputMode="decimal" value={toFaDigits(quantity)} onChange={(event) => setQuantity(parseFaDigits(event.target.value).replace(/[^0-9.,]/g, ''))} aria-label="مقدار" /><button onClick={() => setQuantity(String(Number(quantity) + 1))} aria-label="بیشتر">+</button></div><div className="unit-select"><Select aria-label="واحد" value={unit} onChange={setUnit} options={selectedEntry.portions.map((portion) => ({ value: portion.unit, label: portion.label }))} /></div><button className="btn primary" disabled={busy} onClick={() => void addFood()}>{busy ? '...' : <><Plus size={16} /> ثبت</>}</button></div>}
    </section>

     <section className="nutrition-meals">
       <div className="section-head"><div><span className="section-label">MEAL BREAKDOWN</span><h2>وعده‌های امروز</h2></div><span className="nutrition-date">{toFaDigits(day.date)}</span></div>
       <div className="meal-grid">
         {meals.map(({ key, label, icon: Icon }) => {
           const data = day.meals[key]
           const open = openMeals[key]
           return <article className={`meal-panel${open ? '' : ' is-collapsed'}`} key={key}>
             <header>
               <button type="button" className="meal-toggle" aria-expanded={open}
                 onClick={() => setOpenMeals((state) => ({ ...state, [key]: !state[key] }))}>
                 <Icon size={16} /><b>{label}</b><span>{faNumber(data.calories)} کالری</span>
                 <ChevronDown size={14} className={open ? '' : 'is-flipped'} />
               </button>
             </header>
             {!open ? null : <>
               {data.entries.length === 0
                 ? <p className="meal-empty">هنوز چیزی ثبت نشده.</p>
                 : <ul>{data.entries.map((entry) => editing?.id === entry.id
                   ? <li className="meal-entry editing" key={entry.id}>
                       <input inputMode="decimal" value={toFaDigits(editing.quantity)} onChange={(event) => setEditing({ ...editing, quantity: Number(parseFaDigits(event.target.value).replace(',', '.')) || 0 })} />
                       <Select aria-label="واحد" value={editing.unit} onChange={(unit) => setEditing({ ...editing, unit })} options={Object.keys(unitLabels).map((unitKey) => ({ value: unitKey, label: unitLabels[unitKey] }))} />
                       <button className="icon-action" onClick={() => void saveEdit()} aria-label="ذخیره"><Pencil size={14} /></button>
                       <button className="icon-action" onClick={() => setEditing(null)} aria-label="انصراف"><X size={14} /></button>
                     </li>
                   : <li className="meal-entry" key={entry.id}>
                       <span><b>{entry.food_name}</b><small>{faNumber(entry.quantity)} × {unitLabels[entry.unit] ?? entry.unit} · {faNumber(entry.grams)} گرم</small></span>
                       <span className="meal-entry-actions">
                         <span className="meal-entry-calories">{faNumber(entry.calories)} کالری</span>
                         <button className="icon-action" onClick={() => setEditing({ ...entry })} aria-label="ویرایش"><Pencil size={14} /></button>
                         <button className="icon-action danger" onClick={() => void removeEntry(entry)} aria-label="حذف"><Trash2 size={14} /></button>
                       </span>
                     </li>)}</ul>}
               <button type="button" className="meal-add" onClick={() => addForMeal(key)}><Plus size={14} /> افزودن غذا</button>
             </>}
           </article>
         })}
       </div>
     </section>
     {barcodeOpen && <FoodBarcodeModal open onClose={() => setBarcodeOpen(false)} onPicked={pickBarcodeFood} onQuickAdd={quickAddFromBarcode} />}
     {customOpen && <Modal open onClose={() => setCustomOpen(false)} title="غذای سفارشی" className="nutrition-custom-modal">
       <span className="section-label">CUSTOM FOOD</span>
       <p className="modal-subtitle">مقادیر را برای 100 گرم یا یک واحد وارد کن.</p>
       <label>نام غذا<input value={customFood.name} maxLength={80} onChange={(event) => setCustomFood({ ...customFood, name: event.target.value })} placeholder="مثلاً خوراک خانگی" /></label>
       <label>دسته‌بندی<input value={customFood.category} maxLength={40} onChange={(event) => setCustomFood({ ...customFood, category: event.target.value })} /></label>
        <div className="custom-macro-grid">{([['calories', 'کالری'], ['protein', 'پروتئین'], ['carbs', 'کربوهیدرات'], ['fat', 'چربی']] as const).map(([key, label]) => <label key={key}>{label}<input inputMode="decimal" value={toFaDigits(customFood[key])} onChange={(event) => setCustomFood({ ...customFood, [key]: Number(parseFaDigits(event.target.value).replace(',', '.')) || 0 })} /></label>)}</div>
       <div className="modal-actions"><Button variant="ghost" onClick={() => setCustomOpen(false)}>انصراف</Button><Button variant="primary" loading={busy} disabled={!customFood.name.trim()} onClick={() => void saveCustomFood()}>ثبت غذا</Button></div>
     </Modal>}
   </div>
}
