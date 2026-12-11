/**
 * Can this environment render the 3D scene at all?
 *
 * Probed once, synchronously, before the scene chunk (three.js + fiber + drei
 * + the GLB) is requested — so a machine without WebGL (or a jsdom test run)
 * never pays for the3D engine and gets the interactive 2D stage instead.
 * A later context loss is handled by the scene itself (it reports back and
 * the stage swaps to the fallback).
 */
export function canRenderWebGL(): boolean {
  if (typeof document === 'undefined') return false
  // jsdom (and any host without the API at all) has no WebGL constructor:
  // asking it for a context only produces "not implemented" noise.
  if (typeof WebGLRenderingContext === 'undefined') return false
  try {
    const canvas = document.createElement('canvas')
    if (typeof canvas.getContext !== 'function') return false
    const gl = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false })
      ?? canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false })
    return Boolean(gl)
  } catch {
    return false
  }
}
