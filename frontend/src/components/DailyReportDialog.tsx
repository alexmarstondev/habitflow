import { useState } from 'react'
import { Modal } from './ui/Modal'
import { Button } from './ui/Button'
import { toFaDigits } from '../lib/format'
import type { DailyReportResponse } from '../api'

/** One daily-report dialog for Dashboard and Focus: canonical Modal, Persian digits. */
export function DailyReportDialog({ report, onClose }: { report: DailyReportResponse; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  // The backend report text is built for Telegram (Latin digits, ASCII %);
  // on screen it must read like the rest of the app.
  const text = toFaDigits(report.text).replace(/%/g, '%')
  async function copy() {
    await navigator.clipboard.writeText(text)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }
  function download() {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `zentra-daily-report-${report.date}.txt`
    anchor.click()
    URL.revokeObjectURL(url)
  }
  return <Modal open onClose={onClose} title="گزارش روز" className="wide report-modal">
    <pre className="daily-report-preview">{text}</pre>
    <div className="report-actions">
      <Button variant="primary" onClick={() => void copy()}>{copied ? 'کپی شد ✓' : 'کپی در کلیپ‌بورد'}</Button>
      <Button variant="ghost" onClick={download}>دانلود فایل txt</Button>
    </div>
  </Modal>
}
