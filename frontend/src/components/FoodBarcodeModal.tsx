import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, CircleAlert, ExternalLink, Info, Plus, RefreshCw, ScanBarcode, Search } from 'lucide-react'
import {
  createNutritionCustomFood,
  lookupNutritionBarcode,
  type BarcodeLookup,
  type BarcodePer100g,
  type FoodResult,
} from '../api'
import { Badge } from './ui/Badge'
import { Button } from './ui/Button'
import { Modal } from './ui/Modal'

type FoodBarcodeModalProps = {
  open: boolean
  onClose: () => void
  /** A found product was saved to the user's foods and is ready to select. */
  onPicked: (food: FoodResult) => void
  /** A miss / missing values / outage: fall back to manual entry. */
  onQuickAdd: (prefill: { name: string }) => void
}

type Answer =
  | { kind: 'result'; data: BarcodeLookup }
  | { kind: 'failed' }
  | null

type BarcodeDetection = { rawValue: string }
type BarcodeDetectorLike = { detect: (source: CanvasImageSource) => Promise<BarcodeDetection[]> }
type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike

/** Native BarcodeDetector + camera: Chrome/Edge/Android. Elsewhere manual entry. */
function cameraSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false
  const detector = (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector
  return typeof detector === 'function' && typeof navigator.mediaDevices?.getUserMedia === 'function'
}

/** One decimal at most, Latin digits. */
function amount(value: number): string {
  const rounded = Math.round(value * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

/**
 * Food barcode lookup (docs/NUTRITION_RESEARCH.md, #4).
 *
 * One explicit scan / typed code = one backend-proxied Open Food Facts read
 * (no search-as-you-type, no key). Found products show their real per-100 g
 * values and can be saved to the user's foods once; misses, products without
 * energy data and outages fall back to manual entry — never invented numbers.
 */
export function FoodBarcodeModal({ open, onClose, onPicked, onQuickAdd }: FoodBarcodeModalProps) {
  const [cameraAvailable] = useState(cameraSupported)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [answer, setAnswer] = useState<Answer>(null)
  const [message, setMessage] = useState('')
  const [scanError, setScanError] = useState('')
  const [scanning, setScanning] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<number | null>(null)

  const stopCamera = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    const stream = streamRef.current
    streamRef.current = null
    stream?.getTracks().forEach((track) => track.stop())
    const video = videoRef.current
    if (video) video.srcObject = null
    setScanning(false)
  }, [])

  useEffect(() => () => stopCamera(), [stopCamera])

  async function runLookup(raw: string) {
    const cleaned = raw.replace(/[\s-]/g, '')
    if (!cleaned) {
      setAnswer(null)
      setMessage('بارکد را وارد کن.')
      return
    }
    if (!/^\d{8,14}$/.test(cleaned)) {
      setAnswer(null)
      setMessage('بارکد باید ۸ تا ۱۴ رقم باشد.')
      return
    }
    setMessage('')
    setScanError('')
    setBusy(true)
    setCode(cleaned)
    try {
      const data = await lookupNutritionBarcode(cleaned)
      setAnswer({ kind: 'result', data })
    } catch {
      setAnswer({ kind: 'failed' })
    } finally {
      setBusy(false)
    }
  }

  async function saveProduct(data: BarcodeLookup, per: BarcodePer100g) {
    if (saving) return
    setSaving(true)
    setMessage('')
    try {
      const response = await createNutritionCustomFood({
        name: data.name,
        category: data.brand || 'بارکد',
        calories: per.calories,
        protein: per.protein,
        carbs: per.carbs,
        fat: per.fat,
        barcode: data.barcode,
      })
      onPicked(response.food)
    } catch {
      setMessage('ذخیره در غذاهای من انجام نشد؛ دوباره تلاش کن.')
    } finally {
      setSaving(false)
    }
  }

  async function startCamera() {
    if (scanning) return
    const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector
    const media = navigator.mediaDevices
    if (!Detector || !media?.getUserMedia) {
      setScanError('دوربین در این مرورگر در دسترس نیست؛ بارکد را دستی وارد کن.')
      return
    }
    setScanError('')
    setMessage('')
    setScanning(true)
    let stream: MediaStream
    try {
      stream = await media.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
    } catch {
      setScanning(false)
      setScanError('دسترسی به دوربین داده نشد؛ بارکد را دستی وارد کن.')
      return
    }
    streamRef.current = stream
    const video = videoRef.current
    if (!video) {
      stopCamera()
      return
    }
    // jsdom has no srcObject; every real browser that exposes getUserMedia does.
    if ('srcObject' in video) {
      video.srcObject = stream
      try { await video.play() } catch { /* the detect loop still reads frames */ }
    }
    const detector = new Detector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'] })
    const tick = async () => {
      if (!streamRef.current) return
      try {
        const codes = await detector.detect(video)
        const hit = codes.find((item) => item.rawValue)
        if (hit) {
          stopCamera()
          void runLookup(hit.rawValue)
          return
        }
      } catch { /* frame not ready yet */ }
      if (streamRef.current) timerRef.current = window.setTimeout(() => void tick(), 250)
    }
    timerRef.current = window.setTimeout(() => void tick(), 250)
  }

  const result = answer?.kind === 'result' ? answer.data : null
  const unavailable = answer?.kind === 'failed' || (result !== null && !result.found && result.reason === 'unavailable')
  const notFound = result !== null && !result.found && result.reason === 'not_found'
  const noNutrition = result !== null && !result.found && result.reason === 'no_nutrition'
  const product = result !== null && result.found && result.per_100g
    ? { data: result, per: result.per_100g }
    : null

  return (
    <Modal open={open} onClose={onClose} title="ثبت با بارکد محصول" className="barcode-modal">
      <div className="barcode-body">
        <p className="barcode-lead">
          بارکد روی بسته را وارد کن تا مقدارهای هر ۱۰۰ گرم از Open Food Facts خوانده شود؛ اگر محصولی پیدا نشد، همان‌جا دستی ثبتش می‌کنی.
        </p>

        <form className="barcode-form" onSubmit={(event) => { event.preventDefault(); void runLookup(code) }}>
          <label className="barcode-field">
            <span>بارکد محصول</span>
            <span className="barcode-input">
              <ScanBarcode size={18} aria-hidden="true" />
              <input
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/[^0-9\s-]/g, '').slice(0, 20))}
                placeholder="مثلاً 3017620422003"
                aria-label="بارکد محصول"
                inputMode="numeric"
                autoComplete="off"
                dir="ltr"
                maxLength={20}
              />
            </span>
          </label>
          <Button type="submit" variant="primary" loading={busy} icon={<Search size={15} />}>جستجوی بارکد</Button>
        </form>

        {cameraAvailable ? (
          <div className="barcode-camera">
            {scanning
              ? <Button variant="ghost" icon={<Camera size={15} />} onClick={stopCamera}>توقف دوربین</Button>
              : <Button variant="secondary" icon={<Camera size={15} />} onClick={() => void startCamera()}>اسکن با دوربین</Button>}
            <video
              ref={videoRef}
              className={`barcode-video${scanning ? '' : ' is-hidden'}`}
              playsInline
              muted
              aria-hidden="true"
            />
          </div>
        ) : (
          <p className="barcode-hint">
            <Info size={15} aria-hidden="true" />
            <span>اسکن با دوربین در این مرورگر در دسترس نیست؛ بارکد را دستی وارد کن.</span>
          </p>
        )}

        {scanning && (
          <p className="barcode-scanning" role="status">دوربین روشن است؛ بارکد را داخل کادر بگیر.</p>
        )}
        {scanError && (
          <p className="barcode-message" role="alert"><CircleAlert size={15} aria-hidden="true" /><span>{scanError}</span></p>
        )}
        {message && (
          <p className="barcode-message" role="alert"><CircleAlert size={15} aria-hidden="true" /><span>{message}</span></p>
        )}

        {product && (
          <section className="barcode-product" aria-label="نتیجهٔ بارکد">
            <header className="barcode-product-head">
              <div>
                <span className="section-label">OPEN FOOD FACTS</span>
                <h3>{product.data.name}</h3>
                <p className="barcode-product-meta">
                  {[product.data.brand, product.data.quantity].filter(Boolean).join(' · ') || product.data.barcode}
                </p>
              </div>
              <Badge tone="success">پیدا شد</Badge>
            </header>
            <dl className="barcode-macros">
              <div><dt>کالری</dt><dd><bdi dir="ltr">{amount(product.per.calories)}</bdi></dd></div>
              <div><dt>پروتئین</dt><dd><bdi dir="ltr">{amount(product.per.protein)}</bdi></dd></div>
              <div><dt>کربوهیدرات</dt><dd><bdi dir="ltr">{amount(product.per.carbs)}</bdi></dd></div>
              <div><dt>چربی</dt><dd><bdi dir="ltr">{amount(product.per.fat)}</bdi></dd></div>
            </dl>
            <p className="barcode-per">
              مقدارها برای هر ۱۰۰ گرم است؛ دادهٔ مشارکتی Open Food Facts ممکن است کامل یا دقیق نباشد.
            </p>
            <div className="barcode-product-actions">
              <Button
                variant="primary"
                loading={saving}
                icon={<Plus size={15} />}
                onClick={() => void saveProduct(product.data, product.per)}
              >
                ثبت در غذاهای من و انتخاب
              </Button>
              <a
                className="barcode-source"
                href={`https://world.openfoodfacts.org/product/${product.data.barcode}`}
                target="_blank"
                rel="noreferrer"
              >
                داده از Open Food Facts (ODbL)
                <ExternalLink size={12} aria-hidden="true" />
              </a>
            </div>
          </section>
        )}

        {notFound && (
          <div className="barcode-empty" role="status">
            <Info size={18} aria-hidden="true" />
            <div>
              <b>این بارکد در Open Food Facts پیدا نشد.</b>
              <p>می‌توانی مقدارها را دستی وارد کنی؛ ثبت دستی همیشه در دسترس است.</p>
            </div>
            <Button variant="secondary" icon={<Plus size={15} />} onClick={() => onQuickAdd({ name: '' })}>
              ثبت دستی غذا
            </Button>
          </div>
        )}

        {noNutrition && result && (
          <div className="barcode-empty" role="status">
            <Info size={18} aria-hidden="true" />
            <div>
              <b>{result.name}</b>
              <p>این محصول در Open Food Facts مقدار کالری کافی ندارد؛ مقدارها را دستی وارد کن.</p>
            </div>
            <Button variant="secondary" icon={<Plus size={15} />} onClick={() => onQuickAdd({ name: result.name })}>
              ثبت دستی غذا
            </Button>
          </div>
        )}

        {unavailable && (
          <div className="barcode-empty" role="status">
            <Info size={18} aria-hidden="true" />
            <div>
              <b>ارتباط با Open Food Facts برقرار نشد.</b>
              <p>کمی بعد دوباره امتحان کن یا غذا را دستی ثبت کن.</p>
            </div>
            <div className="barcode-empty-actions">
              <Button variant="secondary" icon={<RefreshCw size={15} />} onClick={() => void runLookup(code)}>
                تلاش دوباره
              </Button>
              <Button variant="ghost" icon={<Plus size={15} />} onClick={() => onQuickAdd({ name: '' })}>
                ثبت دستی غذا
              </Button>
            </div>
          </div>
        )}

        <p className="barcode-hint">
          <Info size={15} aria-hidden="true" />
          <span>هر بارکد یک درخواست مستقیم به Open Food Facts است؛ دادهٔ آن زیر مجوز ODbL منتشر می‌شود.</span>
        </p>
      </div>
    </Modal>
  )
}
