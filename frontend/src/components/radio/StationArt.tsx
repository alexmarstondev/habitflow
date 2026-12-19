import type { ReactNode } from 'react'
import './StationArt.css'

/**
 * Station identity artwork — one hand-authored inline-SVG scene per bundled
 * station, painted only with theme tokens (the same technique the theme
 * gallery uses). It gives every station a face instead of a bare glyph, and
 * the identical scene is reused in the station card, the Audio Studio's Now
 * Playing row and the bottom bar so the playing station always reads as one
 * thing. Decorative only: aria-hidden, the station title carries the name.
 */
const SCENES: Record<string, ReactNode> = {
  // Rainy window, open book and a warm desk lamp.
  'lofi-study': (
    <>
      <rect x="13" y="10" width="42" height="34" rx="3" className="sa-soft" />
      <rect x="13" y="10" width="42" height="34" rx="3" className="sa-line" />
      <path d="M34 10v34" className="sa-line" />
      <path d="M19 15l-3 6M27 14l-3 6M40 16l-3 6M48 15l-3 6M23 28l-3 6M45 29l-3 6M51 26l-3 6" className="sa-line-hi" />
      <rect x="6" y="55" width="108" height="2.4" rx="1.2" className="sa-shape" />
      <path d="M14 55c8-4 14-4 22 0v-8c-8-4-14-4-22 0z" className="sa-shape" />
      <path d="M25 47v8" className="sa-line" />
      <circle cx="82" cy="34" r="13" className="sa-glow" />
      <path d="M79 55V26h9" className="sa-line" />
      <path d="M71 26h23l-5-11H77z" className="sa-warn" />
      <rect x="94" y="48" width="10" height="7" rx="1.5" className="sa-shape" />
      <path d="M104 50c3 0 3 3 0 3" className="sa-line" />
      <path d="M97 45c-1.5-2 1.5-3 0-5M101 45c-1.5-2 1.5-3 0-5" className="sa-line" />
    </>
  ),
  // Crescent moon over a sleeping skyline.
  'lofi-night': (
    <>
      <circle cx="16" cy="14" r="1.2" className="sa-star" />
      <circle cx="30" cy="24" r="0.9" className="sa-star" />
      <circle cx="106" cy="16" r="1.2" className="sa-star" />
      <circle cx="98" cy="36" r="0.9" className="sa-star" />
      <circle cx="12" cy="36" r="1" className="sa-star" />
      <path d="M93 11a10 10 0 1 0 8 18a8.2 8.2 0 1 1-8-18z" className="sa-hi" />
      <rect x="5" y="48" width="15" height="32" className="sa-shape" />
      <rect x="22" y="40" width="12" height="40" className="sa-soft" />
      <rect x="36" y="52" width="18" height="28" className="sa-shape" />
      <rect x="56" y="36" width="14" height="44" className="sa-soft" />
      <rect x="72" y="46" width="13" height="34" className="sa-shape" />
      <rect x="88" y="42" width="16" height="38" className="sa-soft" />
      <rect x="106" y="50" width="14" height="30" className="sa-shape" />
      <rect x="25" y="45" width="3" height="3" className="sa-warn" />
      <rect x="60" y="42" width="3" height="3" className="sa-warn" />
      <rect x="63" y="52" width="3" height="3" className="sa-warn" />
      <rect x="92" y="48" width="3" height="3" className="sa-warn" />
      <rect x="42" y="58" width="3" height="3" className="sa-warn" />
    </>
  ),
  // Concentric focus rings around a single bright core.
  'deep-focus': (
    <>
      <circle cx="60" cy="40" r="32" className="sa-line" />
      <circle cx="60" cy="40" r="22" className="sa-soft" />
      <circle cx="60" cy="40" r="13" className="sa-line-hi" />
      <path d="M60 27l10 13-10 13-10-13z" className="sa-hi" />
      <path d="M60 3v74M14 40h92" className="sa-line" strokeDasharray="2 5" />
      <circle cx="60" cy="40" r="4" className="sa-warn" />
    </>
  ),
  // Piano keys under a drifting melody line.
  'study-piano': (
    <>
      <path d="M22 28c14-16 36-16 50-6s28 6 34-8" className="sa-line-hi" />
      <circle cx="34" cy="22" r="3.4" className="sa-hi" />
      <path d="M37.4 22V9" className="sa-line-hi" />
      <circle cx="62" cy="17" r="3.4" className="sa-hi" />
      <path d="M65.4 17V5" className="sa-line-hi" />
      <path d="M37.4 9c8 2 20 4 28 8" className="sa-line-hi" />
      <rect x="10" y="46" width="100" height="26" rx="4" className="sa-soft" />
      <path d="M24 46v26M38 46v26M52 46v26M66 46v26M80 46v26M94 46v26" className="sa-line" />
      <rect x="20" y="46" width="8" height="15" rx="1.6" className="sa-shape" />
      <rect x="34" y="46" width="8" height="15" rx="1.6" className="sa-shape" />
      <rect x="62" y="46" width="8" height="15" rx="1.6" className="sa-shape" />
      <rect x="76" y="46" width="8" height="15" rx="1.6" className="sa-shape" />
      <rect x="90" y="46" width="8" height="15" rx="1.6" className="sa-shape" />
    </>
  ),
  // A small planet and its tilted orbits.
  'ambient-drift': (
    <>
      <circle cx="18" cy="16" r="1.1" className="sa-star" />
      <circle cx="102" cy="12" r="1.3" className="sa-star" />
      <circle cx="34" cy="30" r="0.9" className="sa-star" />
      <circle cx="88" cy="62" r="1" className="sa-star" />
      <ellipse cx="60" cy="42" rx="48" ry="13" transform="rotate(-14 60 42)" className="sa-line" />
      <ellipse cx="60" cy="42" rx="36" ry="9" transform="rotate(22 60 42)" className="sa-line-hi" />
      <circle cx="60" cy="42" r="15" className="sa-soft" />
      <circle cx="60" cy="42" r="15" className="sa-line" />
      <circle cx="97" cy="28" r="3.4" className="sa-hi" />
      <circle cx="25" cy="56" r="2.2" className="sa-warn" />
    </>
  ),
  // Harp-like arcs over layered dream hills.
  'ambient-dream': (
    <>
      <circle cx="20" cy="16" r="1.1" className="sa-star" />
      <circle cx="101" cy="14" r="1.3" className="sa-star" />
      <circle cx="84" cy="24" r="0.9" className="sa-star" />
      <path d="M16 46c11-28 77-28 88 0" className="sa-line-hi" />
      <path d="M32 46c7-16 49-16 56 0" className="sa-line" />
      <circle cx="60" cy="45" r="4.6" className="sa-warn" />
      <path d="M0 58c18-12 34-12 52-2s36 8 68-6v30H0z" className="sa-soft" />
      <path d="M0 66c22-8 38-6 56 0s38 4 64-4v18H0z" className="sa-shape" />
    </>
  ),
  // A synth pulse with a lightning bolt through it.
  'electro-energy': (
    <>
      <path d="M0 42h14l6-15 8 29 7-21 6 13h14l6-25 8 46 7-31 6 11h38" className="sa-line-hi" />
      <polygon points="88,8 72,40 84,40 74,70 100,32 88,32 96,8" className="sa-warn" />
      <circle cx="18" cy="64" r="2.6" className="sa-hi" />
      <circle cx="102" cy="62" r="2.2" className="sa-hi" />
      <path d="M8 12l10 10M24 54l10 10M30 10l8 8" className="sa-line" />
    </>
  ),
  // Striped synthwave sun over a perspective grid.
  'synth-night': (
    <>
      <circle cx="60" cy="33" r="19" className="sa-warn" />
      <rect x="40" y="31" width="40" height="2.4" className="sa-cut" />
      <rect x="41" y="37" width="38" height="2.8" className="sa-cut" />
      <rect x="44" y="43" width="32" height="3.2" className="sa-cut" />
      <path d="M0 54h120" className="sa-line-hi" />
      <path d="M0 61h120M0 69h120" className="sa-line" />
      <path d="M60 54L-10 80M60 54l-30 26M60 54L8 80M60 54l26 26M60 54l52 26M60 54l86 26M60 54L112 80M60 54l-52 26" className="sa-line" />
    </>
  ),
  // Vinyl groove with an art-deco fan above it.
  'jazz-lounge': (
    <>
      <path d="M28 26c7-13 19-18 32-18s25 5 32 18" className="sa-line" />
      <path d="M38 26c5-8 13-12 22-12s17 4 22 12" className="sa-line" />
      <path d="M60 8v18M46 12l7 14M74 12l-7 14M34 17l11 10M86 17L75 27" className="sa-line-warn" />
      <circle cx="60" cy="47" r="24" className="sa-shape" />
      <circle cx="60" cy="47" r="18.5" className="sa-line-hi" />
      <circle cx="60" cy="47" r="12" className="sa-line" />
      <circle cx="60" cy="47" r="4.6" className="sa-warn" />
      <circle cx="60" cy="47" r="1.4" className="sa-cut" />
    </>
  ),
  // A street lamp over a late-night city block.
  'jazz-after-hours': (
    <>
      <circle cx="99" cy="14" r="5" className="sa-hi" />
      <circle cx="20" cy="14" r="1" className="sa-star" />
      <circle cx="36" cy="10" r="0.9" className="sa-star" />
      <polygon points="43,25 49,25 66,74 24,74" className="sa-glow" />
      <path d="M27 74V20h17" className="sa-line" />
      <circle cx="46" cy="23" r="4.2" className="sa-warn" />
      <rect x="58" y="46" width="16" height="34" className="sa-shape" />
      <rect x="76" y="38" width="13" height="42" className="sa-soft" />
      <rect x="91" y="50" width="12" height="30" className="sa-shape" />
      <rect x="105" y="44" width="13" height="36" className="sa-soft" />
      <rect x="62" y="52" width="3" height="3" className="sa-warn" />
      <rect x="80" y="44" width="3" height="3" className="sa-warn" />
      <rect x="83" y="54" width="3" height="3" className="sa-warn" />
      <rect x="96" y="56" width="3" height="3" className="sa-warn" />
    </>
  ),
  // Sunrise over two hills with birds in the sky.
  'relax-morning': (
    <>
      <circle cx="60" cy="44" r="15" className="sa-warn" />
      <path d="M60 20v7M60 61v-5M36 44h7M77 44h7M43 27l5 5M72 32l5-5" className="sa-line-warn" />
      <path d="M78 16c3-3 6-3 9 0M90 17c3-3 6-3 9 0" className="sa-line" />
      <path d="M0 62c20-14 40-14 58 0s40 12 62 0v20H0z" className="sa-soft" />
      <path d="M0 70c26-8 46-6 62 0s36 2 58-2v14H0z" className="sa-shape" />
    </>
  ),
  // A low sun over slow evening waves.
  'relax-evening': (
    <>
      <circle cx="86" cy="24" r="12" className="sa-hi" />
      <path d="M78 40h16M81 45h10M84 50h4" className="sa-line-hi" />
      <path d="M0 58c10-5 20-5 30 0s20 5 30 0 20-5 30 0 20 5 30 0" className="sa-line" />
      <path d="M0 66c10-5 20-5 30 0s20 5 30 0 20-5 30 0 20 5 30 0" className="sa-line-hi" />
      <path d="M0 74c10-5 20-5 30 0s20 5 30 0 20-5 30 0 20 5 30 0" className="sa-soft" />
      <path d="M0 74c10-5 20-5 30 0s20 5 30 0 20-5 30 0 20 5 30 0" className="sa-line" />
    </>
  ),
}

export function StationArt({ id, className = '' }: { id: string; className?: string }) {
  const key = SCENES[id] ? id : 'lofi-study'
  return (
    <span className={`sa sa-${key}${className ? ` ${className}` : ''}`} aria-hidden="true">
      <svg viewBox="0 0 120 80" preserveAspectRatio="xMidYMid slice" focusable="false" aria-hidden="true">
        {SCENES[key]}
      </svg>
    </span>
  )
}
