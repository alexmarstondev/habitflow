import type { ReactNode } from 'react'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'
import './ui.css'

type PageTransitionProps = { pageKey: string; children: ReactNode; className?: string }

/**
 * Purposeful page/tab transition (Appendix A.6): 150–200ms fade + slight
 * slide, skipped entirely under prefers-reduced-motion.
 */
export function PageTransition({ pageKey, children, className = '' }: PageTransitionProps) {
  const reduced = usePrefersReducedMotion()
  return <div key={pageKey} className={`pagetransition${reduced ? ' no-motion' : ''} ${className}`.trim()}>
    {children}
  </div>
}
