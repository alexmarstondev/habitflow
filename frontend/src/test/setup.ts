import '@testing-library/jest-dom/vitest'

// jsdom has no ResizeObserver; @visx/responsive (used by the vendored Bklit
// charts) constructs one when a chart mounts inside a sized parent.
if (typeof window !== 'undefined' && typeof window.ResizeObserver === 'undefined') {
  class ResizeObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  window.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver
}

