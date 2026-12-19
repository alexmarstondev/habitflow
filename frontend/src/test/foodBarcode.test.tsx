import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api')
  return {
    ...actual,
    lookupNutritionBarcode: vi.fn(),
    createNutritionCustomFood: vi.fn(),
  }
})

import { FoodBarcodeModal } from '../components/FoodBarcodeModal'
import {
  createNutritionCustomFood,
  lookupNutritionBarcode,
  type BarcodeLookup,
  type FoodResult,
} from '../api'
import en from '../i18n/en'

const NUTELLA: BarcodeLookup = {
  barcode: '3017620422003',
  found: true,
  reason: '',
  name: 'Nutella',
  brand: 'Ferrero',
  quantity: '400 g',
  per_100g: { calories: 539, protein: 6.3, carbs: 57.5, fat: 30.9 },
  source: 'Open Food Facts',
}

const SAVED: FoodResult = {
  id: 'custom-nutella', name: 'Nutella', category: 'Ferrero', unit: 'g', portion: '۱۰۰ گرم',
  quantity: 1, grams: 100, calories: 539, protein: 6.3, carbs: 57.5, fat: 30.9,
  portions: [{ unit: 'g', label: '۱۰۰ گرم', grams: 100 }], favorite: false, barcode: '3017620422003',
}

const MISS = (reason: BarcodeLookup['reason'], name = ''): BarcodeLookup => ({
  barcode: '6260000000000', found: false, reason, name, brand: name ? 'بربری' : '',
  quantity: '', per_100g: null, source: 'Open Food Facts',
})

function renderModal() {
  const props = { open: true, onClose: vi.fn(), onPicked: vi.fn(), onQuickAdd: vi.fn() }
  render(<FoodBarcodeModal {...props} />)
  return props
}

function submitCode(code: string) {
  const input = screen.getByRole('textbox', { name: 'بارکد محصول' })
  fireEvent.change(input, { target: { value: code } })
  fireEvent.click(screen.getByRole('button', { name: /جستجوی بارکد/ }))
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('food barcode lookup modal', () => {
  it('validates the barcode locally and explains the camera fallback in unsupported browsers', () => {
    const { onPicked, onQuickAdd } = renderModal()
    expect(screen.getByRole('heading', { name: 'ثبت با بارکد محصول' })).toBeTruthy()
    expect(screen.getByText(/اسکن با دوربین در این مرورگر در دسترس نیست/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /اسکن با دوربین/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /جستجوی بارکد/ }))
    expect(screen.getByRole('alert').textContent).toContain('بارکد را وارد کن.')
    expect(lookupNutritionBarcode).not.toHaveBeenCalled()

    // Letters never enter the field; a short code is rejected before any request.
    const input = screen.getByRole('textbox', { name: 'بارکد محصول' }) as HTMLInputElement
    fireEvent.change(input, { target: { value: '12ab34' } })
    expect(input.value).toBe('1234')
    fireEvent.click(screen.getByRole('button', { name: /جستجوی بارکد/ }))
    expect(screen.getByRole('alert').textContent).toContain('بارکد باید ۸ تا ۱۴ رقم باشد.')
    expect(lookupNutritionBarcode).not.toHaveBeenCalled()
    expect(onPicked).not.toHaveBeenCalled()
    expect(onQuickAdd).not.toHaveBeenCalled()
  })

  it('shows real per-100 g values from Open Food Facts and saves the product once', async () => {
    vi.mocked(lookupNutritionBarcode).mockResolvedValue(NUTELLA)
    vi.mocked(createNutritionCustomFood).mockResolvedValue({ ok: true, food: SAVED })
    const { onPicked } = renderModal()

    submitCode('3017 620-422003')
    await screen.findByRole('heading', { name: 'Nutella' })
    expect(lookupNutritionBarcode).toHaveBeenCalledWith('3017620422003')
    expect(screen.getByText('Ferrero · 400 g')).toBeTruthy()
    expect(screen.getByText('پیدا شد')).toBeTruthy()
    const macros = document.querySelector('.barcode-macros')?.textContent ?? ''
    expect(macros).toContain('539')
    expect(macros).toContain('6.3')
    expect(macros).toContain('57.5')
    expect(macros).toContain('30.9')
    const source = screen.getByRole('link', { name: /داده از Open Food Facts/ }) as HTMLAnchorElement
    expect(source.href).toBe('https://world.openfoodfacts.org/product/3017620422003')
    expect(source.target).toBe('_blank')
    expect(document.querySelector('.barcode-per')?.textContent).toContain('هر ۱۰۰ گرم')

    expect(createNutritionCustomFood).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /ثبت در غذاهای من و انتخاب/ }))
    await waitFor(() => expect(onPicked).toHaveBeenCalledWith(SAVED))
    expect(createNutritionCustomFood).toHaveBeenCalledWith({
      name: 'Nutella', category: 'Ferrero', calories: 539, protein: 6.3, carbs: 57.5, fat: 30.9,
      barcode: '3017620422003',
    })
  })

  it('degrades to manual entry on a miss and on a product without calorie data', async () => {
    vi.mocked(lookupNutritionBarcode).mockResolvedValueOnce(MISS('not_found'))
    const first = renderModal()
    submitCode('6260000000000')
    await screen.findByText('این بارکد در Open Food Facts پیدا نشد.')
    expect(screen.queryByRole('button', { name: /ثبت در غذاهای من/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /ثبت دستی غذا/ }))
    expect(first.onQuickAdd).toHaveBeenCalledWith({ name: '' })
    cleanup()

    vi.mocked(lookupNutritionBarcode).mockResolvedValueOnce(MISS('no_nutrition', 'نان تست'))
    const second = renderModal()
    submitCode('6260000000000')
    await screen.findByText('نان تست')
    expect(screen.getByText(/مقدار کالری کافی ندارد/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /ثبت دستی غذا/ }))
    expect(second.onQuickAdd).toHaveBeenCalledWith({ name: 'نان تست' })
  })

  it('reports outages honestly and retries the same code', async () => {
    vi.mocked(lookupNutritionBarcode)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(NUTELLA)
    const { onQuickAdd } = renderModal()

    submitCode('3017620422003')
    await screen.findByText('ارتباط با Open Food Facts برقرار نشد.')
    expect(screen.queryByRole('heading', { name: 'Nutella' })).toBeNull()
    expect(lookupNutritionBarcode).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: /ثبت دستی غذا/ }))
    expect(onQuickAdd).toHaveBeenCalledWith({ name: '' })

    fireEvent.click(screen.getByRole('button', { name: /تلاش دوباره/ }))
    await screen.findByRole('heading', { name: 'Nutella' })
    expect(lookupNutritionBarcode).toHaveBeenCalledTimes(2)
    expect(lookupNutritionBarcode).toHaveBeenLastCalledWith('3017620422003')
  })

  it('uses the native BarcodeDetector camera path, fills the code and stops the stream', async () => {
    const stop = vi.fn()
    const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] })
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true })
    class FakeDetector {
      static formats: string[][] = []
      constructor(options?: { formats?: string[] }) { FakeDetector.formats.push(options?.formats ?? []) }
      async detect() { return FakeDetector.formats.length ? [{ rawValue: '3017620422003' }] : [] }
    }
    vi.stubGlobal('BarcodeDetector', FakeDetector)
    vi.mocked(lookupNutritionBarcode).mockResolvedValue(NUTELLA)
    renderModal()

    const scan = screen.getByRole('button', { name: /اسکن با دوربین/ })
    expect(screen.queryByText(/اسکن با دوربین در این مرورگر در دسترس نیست/)).toBeNull()
    fireEvent.click(scan)
    await screen.findByRole('status')
    expect(screen.getByRole('status').textContent).toContain('دوربین روشن است')
    await waitFor(() => expect(lookupNutritionBarcode).toHaveBeenCalledWith('3017620422003'), { timeout: 3000 })
    await screen.findByRole('heading', { name: 'Nutella' })
    expect((screen.getByRole('textbox', { name: 'بارکد محصول' }) as HTMLInputElement).value).toBe('3017620422003')
    expect(getUserMedia).toHaveBeenCalledWith({ video: { facingMode: 'environment' }, audio: false })
    expect(FakeDetector.formats[0]).toContain('ean_13')
    expect(stop).toHaveBeenCalled()
    expect(screen.queryByRole('status')).toBeNull()
  })
})

describe('barcode wiring and attribution', () => {
  const source = (path: string) =>
    (import.meta.glob('/src/**/*.{tsx,ts}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>)[path]

  it('mounts the barcode modal only inside the gated tracker, never in the public Beta preview', () => {
    const page = source('/src/views/CaloriesPage.tsx')
    expect(page).toContain("import { FoodBarcodeModal } from '../components/FoodBarcodeModal'")
    expect(page).toContain('<FoodBarcodeModal open onClose={() => setBarcodeOpen(false)}')
    expect(page).toContain('onQuickAdd={quickAddFromBarcode}')
    expect(page).toContain('function pickBarcodeFood(food: FoodResult) {')
    expect(page).toContain('chooseFood(food)')
    expect(page).toContain('>ثبت با بارکد</Button>')

    const preview = source('/src/views/CalorieBeta.tsx')
    expect(preview).not.toContain('FoodBarcodeModal')
    expect(preview).not.toContain('lookupNutritionBarcode')
    expect(preview).not.toContain('/api/nutrition/barcode')
    // The preview's roadmap now names the real barcode feature honestly.
    expect(preview).toContain('ثبت با بارکد محصول')
    expect(preview).toContain('اسکن بارکد محصولات با Open Food Facts انجام می‌شود')
  })

  it('carries Open Food Facts + ODbL attribution in Settings and translates the new UI', () => {
    const settings = source('/src/views/SettingsPage.tsx')
    expect(settings).toContain('https://world.openfoodfacts.org')
    expect(settings).toContain('Product data: Open Food Facts')
    expect(settings).toContain('https://opendatacommons.org/licenses/odbl/1-0/')
    expect(settings).toContain('ODbL 1.0')

    expect(en['ثبت با بارکد محصول']).toBe('Log by product barcode')
    expect(en['بارکد محصول']).toBe('Product barcode')
    expect(en['جستجوی بارکد']).toBe('Look up barcode')
    expect(en['اسکن با دوربین']).toBe('Scan with camera')
    expect(en['ثبت در غذاهای من و انتخاب']).toBe('Save to my foods and select')
    expect(en['ثبت دستی غذا']).toBe('Enter food manually')
    expect(en['ارتباط با Open Food Facts برقرار نشد.']).toBe('Could not reach Open Food Facts.')
    expect(en['این بارکد در Open Food Facts پیدا نشد.']).toBe('This barcode was not found in Open Food Facts.')
    expect(en['داده از Open Food Facts (ODbL)']).toBe('Data from Open Food Facts (ODbL)')
  })
})
