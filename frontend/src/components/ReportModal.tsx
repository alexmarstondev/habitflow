import { useState, type FormEvent } from 'react'
import { LifeBuoy, Send, Check, X, AlertTriangle } from 'lucide-react'
import { submitReport, type ReportKind } from '../api'
import { ZentraTextarea } from './ZentraTextarea'

const KINDS: { value: ReportKind; label: string }[] = [
  { value: 'bug', label: 'مشکل فنی' },
  { value: 'feedback', label: 'پیشنهاد / بازخورد' },
  { value: 'abuse', label: 'گزارش تخلف' },
  { value: 'other', label: 'سایر' },
]

export function ReportModal({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState<ReportKind>('bug')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [destination, setDestination] = useState<'admins' | 'group'>('admins')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; message: string; delivered?: number; queued?: boolean } | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (message.trim().length < 2 || busy) return
    setBusy(true)
    try {
      const res = await submitReport({
        kind,
        subject: subject.trim(),
        message: message.trim(),
        page: location.pathname,
        destination,
      })
      setResult({ ok: res.ok, message: res.message, delivered: res.delivered, queued: res.queued })
    } catch {
      setResult({ ok: false, message: 'ارسال گزارش ناموفق بود. لطفاً دوباره تلاش کنید.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal wide report-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="گزارش به مدیران">
        <button className="modal-close" aria-label="بستن" onClick={onClose}><X size={16} /></button>
        <span className="section-label">CONTACT ADMINS</span>
        <h2>گزارش مشکل یا پیشنهاد</h2>
        <p>پیامت مستقیماً برای مدیران زنترا ارسال می‌شود.</p>

        {result ? (
          <div className={`report-result ${result.ok ? 'ok' : 'err'}`}>
            {result.ok
              ? <Check size={18} />
              : <AlertTriangle size={18} />}
            <div>
              <b>{result.ok ? 'ارسال شد' : 'خطا'}</b>
              <p>{result.message}</p>
              {result.ok && result.queued && (
                <small>گزارش در صف ارسال قرار گرفت و به‌زودی تحویل داده می‌شود.</small>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={submit}>
            <div className="report-kinds" role="radiogroup" aria-label="نوع گزارش">
              {KINDS.map((k) => (
                <button type="button" key={k.value} role="radio" aria-checked={kind === k.value}
                  className={kind === k.value ? 'active' : ''} onClick={() => setKind(k.value)}>
                  {k.label}
                </button>
              ))}
            </div>
            <input value={subject} maxLength={160} onChange={(e) => setSubject(e.target.value)}
              placeholder="موضوع (اختیاری)" />
            <ZentraTextarea value={message} maxLength={2000} onChange={(e) => setMessage(e.target.value)}
              rows={5} placeholder="مشکل یا پیشنهادت را بنویس…" />
            <div className="report-destination" role="radiogroup" aria-label="مقصد گزارش">
              <span>ارسال به</span>
              <button type="button" role="radio" aria-checked={destination === 'admins'}
                className={destination === 'admins' ? 'active' : ''} onClick={() => setDestination('admins')}>
                فقط مدیران
              </button>
              <button type="button" role="radio" aria-checked={destination === 'group'}
                className={destination === 'group' ? 'active' : ''} onClick={() => setDestination('group')}>
                گروه Zentra
              </button>
            </div>
            <button type="submit" className="btn3d" disabled={busy || message.trim().length < 2}>
              <Send size={15} /> {busy ? 'در حال ارسال…' : 'ارسال گزارش'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

export function ReportButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="icon-btn" aria-label="گزارش به مدیران" title="گزارش / پشتیبانی"
      onClick={onClick}>
      <LifeBuoy size={17} />
    </button>
  )
}
