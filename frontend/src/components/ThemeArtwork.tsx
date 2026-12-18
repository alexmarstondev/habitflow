import type { ThemeId } from '../lib/theme'
import './ThemeArtwork.css'

/**
 * ThemeArtwork — a miniature landscape for each theme card in the Appearance
 * gallery, painted from the card's OWN tokens (`data-theme` scope).
 *
 * Before this, every theme card showed the same abstract skeleton with four
 * swapped colours: the gallery sold palettes, not identities. These are
 * hand-authored inline SVGs (no raster, no photograph, no third-party art)
 * whose only paint is `var(--…)` / `color-mix()` — so a theme's scene is
 * always in its own palette and can never drift from `themes.css`.
 *
 * Geometry lives in a 240×56 viewBox. The art band is wide (≈5.6:1 on desktop,
 * ≈2.8:1 on a 390px phone); `preserveAspectRatio="xMidYMid slice"` keeps the
 * central 40–200 band of the scene in frame on phones, which is why every
 * composition keeps its subject near the middle. Purely decorative: hidden
 * from assistive tech (the card already names the theme).
 */

type SceneId =
  | 'peaks' | 'eclipse' | 'castle' | 'city-tokyo' | 'city-cyber' | 'grid'
  | 'pines' | 'meadow' | 'waves' | 'frost' | 'bloom' | 'arch' | 'cosmos'
  | 'signal' | 'pixel'

const SCENE_BY_THEME: Record<ThemeId, SceneId> = {
  'midnight': 'peaks',
  'manhunt': 'eclipse',
  'dark-rpg': 'castle',
  'tokyo-night': 'city-tokyo',
  'cyberpunk-2077': 'city-cyber',
  'cyber-lab': 'grid',
  'forest': 'pines',
  'duolingo-dark': 'pines',
  'duolingo': 'meadow',
  'nature': 'meadow',
  'ocean': 'waves',
  'frost': 'frost',
  'pastel': 'bloom',
  'rose-quartz': 'bloom',
  'love': 'bloom',
  'academia': 'arch',
  'cosmic': 'cosmos',
  'spotify': 'signal',
  'pixel': 'pixel',
}

function Stars({ points }: { points: Array<[number, number, number]> }) {
  return <g className="ta-ink">
    {points.map(([cx, cy, o], i) => <circle key={i} cx={cx} cy={cy} r={o > 0.6 ? 1 : 0.7} opacity={o} />)}
  </g>
}

function Peaks() {
  return <>
    <circle className="ta-glow" cx="168" cy="14" r="22" />
    <circle className="ta-orb" cx="168" cy="14" r="7.5" />
    <Stars points={[[28, 10, 0.55], [52, 20, 0.4], [94, 8, 0.5], [122, 18, 0.45], [206, 10, 0.5], [224, 22, 0.4]]} />
    <path className="ta-far" d="M0 46 L34 26 L58 38 L96 12 L132 40 L170 22 L208 42 L240 30 V56 H0 Z" />
    <path className="ta-stroke" strokeOpacity=".45" d="M96 12 L108 22 M34 26 L43 31 M170 22 L163 29" />
    <path className="ta-mid" d="M0 54 L26 38 L54 48 L88 30 L120 50 L158 36 L196 52 L232 40 V56 H0 Z" />
    <path className="ta-near" d="M0 56 V50 L40 43 L84 52 L128 44 L176 53 L218 46 L240 52 V56 Z" />
  </>
}

function Eclipse() {
  return <>
    <circle className="ta-glow" cx="122" cy="30" r="34" />
    <circle className="ta-orb" cx="122" cy="30" r="18" />
    <circle className="ta-void" cx="129" cy="26" r="16" />
    <Stars points={[[24, 12, 0.5], [52, 24, 0.4], [78, 10, 0.45], [182, 12, 0.5], [210, 22, 0.4], [228, 8, 0.45], [158, 8, 0.35]]} />
    <path className="ta-far" d="M0 44 L20 34 L44 42 L72 30 L98 44 L122 36 L146 46 L174 32 L204 44 L240 36 V56 H0 Z" />
    <path className="ta-mid" d="M0 52 L28 42 L54 50 L86 38 L118 50 L150 40 L184 50 L214 42 L240 48 V56 H0 Z" />
    <path className="ta-near" d="M0 56 V49 L36 42 L68 52 L102 44 L136 53 L172 42 L210 51 L240 45 V56 Z" />
  </>
}

function Castle() {
  return <>
    <circle className="ta-glow" cx="176" cy="15" r="20" />
    <circle className="ta-orb" cx="176" cy="15" r="8" />
    <circle className="ta-void" cx="180" cy="12" r="7" />
    <Stars points={[[30, 12, 0.5], [58, 22, 0.4], [86, 8, 0.45], [212, 10, 0.45], [226, 24, 0.35]]} />
    <path className="ta-far" d="M0 46 L30 30 L64 42 L100 24 L140 44 L186 30 L222 42 L240 34 V56 H0 Z" />
    <g className="ta-mid">
      <rect x="92" y="27" width="14" height="29" />
      <polygon points="88,27 99,12 110,27" />
      <rect x="112" y="33" width="10" height="23" />
      <polygon points="108,33 117,23 126,33" />
      <rect x="124" y="17" width="13" height="39" />
      <polygon points="120,17 130.5,2 141,17" />
    </g>
    <g className="ta-accent" opacity=".85">
      <rect x="128" y="23" width="2.6" height="4" />
      <rect x="96" y="33" width="2.4" height="3.4" />
      <rect x="115" y="38" width="2.2" height="3" />
    </g>
    <path className="ta-near" d="M0 56 V50 L44 44 L88 52 L140 46 L196 53 L240 47 V56 Z" />
  </>
}

function CityTokyo() {
  return <>
    <circle className="ta-glow" cx="206" cy="13" r="16" />
    <circle className="ta-orb" cx="206" cy="13" r="6" />
    <g className="ta-far">
      <rect x="14" y="34" width="16" height="22" />
      <rect x="56" y="38" width="18" height="18" />
      <rect x="98" y="30" width="12" height="26" />
      <rect x="138" y="32" width="18" height="24" />
      <rect x="178" y="36" width="20" height="20" />
      <rect x="222" y="38" width="14" height="18" />
    </g>
    <g className="ta-mid">
      <rect x="34" y="26" width="16" height="30" />
      <rect x="76" y="18" width="18" height="38" />
      <rect x="112" y="8" width="18" height="48" />
      <rect x="156" y="22" width="16" height="34" />
      <rect x="200" y="26" width="16" height="30" />
    </g>
    <path className="ta-stroke" strokeOpacity=".55" d="M121 8 V1" />
    <g className="ta-accent" opacity=".85">
      <rect x="80" y="22" width="2.6" height="3" /><rect x="87" y="22" width="2.6" height="3" />
      <rect x="80" y="30" width="2.6" height="3" /><rect x="87" y="38" width="2.6" height="3" />
      <rect x="116" y="14" width="2.6" height="3" /><rect x="124" y="14" width="2.6" height="3" />
      <rect x="116" y="24" width="2.6" height="3" /><rect x="124" y="34" width="2.6" height="3" />
      <rect x="160" y="28" width="2.6" height="3" /><rect x="168" y="38" width="2.6" height="3" />
      <rect x="40" y="32" width="2.6" height="3" /><rect x="206" y="32" width="2.6" height="3" />
    </g>
    <path className="ta-near" d="M0 56 V52 H34 V48 H82 V52 H140 V49 H198 V52 H240 V56 Z" />
  </>
}

function CityCyber() {
  return <>
    <circle className="ta-glow" cx="58" cy="15" r="22" />
    <circle className="ta-orb" cx="58" cy="15" r="10" />
    <g className="ta-far">
      <rect x="10" y="30" width="18" height="26" />
      <rect x="86" y="36" width="16" height="20" />
      <rect x="128" y="28" width="14" height="28" />
      <rect x="170" y="34" width="20" height="22" />
      <rect x="214" y="30" width="16" height="26" />
    </g>
    <g className="ta-mid">
      <rect x="34" y="24" width="16" height="32" />
      <path d="M108 56 V16 H126 V56 Z" />
      <path d="M148 56 V22 L162 14 V56 Z" />
      <rect x="190" y="20" width="18" height="36" />
      <path d="M230 56 V26 L240 20 V56 Z" />
    </g>
    <path className="ta-stroke" strokeOpacity=".6" d="M108 16 L100 6 M190 20 L198 4" />
    <g className="ta-accent" opacity=".9">
      <rect x="112" y="22" width="3" height="6" /><rect x="120" y="34" width="3" height="6" />
      <rect x="152" y="28" width="2.6" height="5" /><rect x="156" y="40" width="2.6" height="5" />
      <rect x="196" y="26" width="3" height="6" /><rect x="202" y="38" width="3" height="6" />
      <rect x="40" y="30" width="2.6" height="5" /><rect x="46" y="42" width="2.6" height="5" />
    </g>
    <path className="ta-near" d="M0 56 V50 H48 V46 H104 V51 H160 V47 H220 V51 H240 V56 Z" />
  </>
}

function GridLab() {
  return <>
    <circle className="ta-glow" cx="120" cy="18" r="24" />
    <circle className="ta-orb" cx="120" cy="18" r="8" />
    <g className="ta-stroke" strokeOpacity=".4">
      <path d="M0 38 H240" />
      <path d="M120 38 L20 56 M120 38 L70 56 M120 38 L120 56 M120 38 L170 56 M120 38 L220 56" />
      <path d="M0 45 H240 M0 51 H240" />
    </g>
    <g className="ta-accent" opacity=".85">
      <rect x="34" y="29" width="3.5" height="9" />
      <rect x="43" y="24" width="3.5" height="14" />
      <rect x="52" y="31" width="3.5" height="7" />
      <rect x="180" y="27" width="3.5" height="11" />
      <rect x="189" y="22" width="3.5" height="16" />
      <rect x="198" y="30" width="3.5" height="8" />
    </g>
    <g className="ta-ink">
      <circle cx="42" cy="10" r="0.9" opacity=".45" />
      <circle cx="196" cy="9" r="0.9" opacity=".45" />
      <circle cx="216" cy="18" r="0.7" opacity=".35" />
      <circle cx="24" cy="20" r="0.7" opacity=".35" />
    </g>
  </>
}

function Pine({ x, y, s }: { x: number; y: number; s: number }) {
  // Three stacked tiers + trunk; (x, y) is the top tip, s scales the tree.
  return <g transform={`translate(${x} ${y}) scale(${s})`}>
    <polygon points="0,0 -8,15 8,15" />
    <polygon points="0,10 -11,27 11,27" />
    <polygon points="0,20 -14,40 14,40" />
    <rect x="-2" y="40" width="4" height="8" />
  </g>
}

function Pines() {
  return <>
    <circle className="ta-glow" cx="184" cy="14" r="18" />
    <circle className="ta-orb" cx="184" cy="14" r="6" />
    <path className="ta-far" d="M0 44 Q40 28 82 40 T160 36 T240 42 V56 H0 Z" />
    <g className="ta-mid">
      <Pine x={44} y={18} s={0.85} />
      <Pine x={72} y={10} s={1.05} />
      <Pine x={206} y={20} s={0.8} />
    </g>
    <g className="ta-near">
      <Pine x={120} y={16} s={0.95} />
      <Pine x={150} y={24} s={0.7} />
      <Pine x={20} y={26} s={0.7} />
    </g>
    <path className="ta-front" d="M0 56 V50 Q52 42 108 50 T206 48 T240 52 V56 Z" />
  </>
}

function Meadow() {
  return <>
    <circle className="ta-glow" cx="182" cy="15" r="20" />
    <circle className="ta-orb" cx="182" cy="15" r="7.5" />
    <g className="ta-stroke" strokeOpacity=".45">
      <path d="M182 2 V0 M196 6 L199 3 M168 6 L165 3 M200 16 H203 M164 16 H161" />
    </g>
    <path className="ta-far" d="M0 42 Q46 29 96 40 T240 36 V56 H0 Z" />
    <path className="ta-mid" d="M0 48 Q60 36 124 46 T240 44 V56 H0 Z" />
    <path className="ta-near" d="M0 56 Q48 46 100 52 T210 50 T240 54 V56 Z" />
    <g className="ta-mid">
      <rect x="42" y="33" width="3" height="13" />
      <circle cx="43.5" cy="29" r="9" />
      <rect x="70" y="37" width="2.4" height="10" />
      <circle cx="71" cy="34" r="6" />
    </g>
  </>
}

function Waves() {
  return <>
    <circle className="ta-glow" cx="164" cy="12" r="20" />
    <circle className="ta-orb" cx="164" cy="12" r="7" />
    <path className="ta-far" d="M0 40 L22 30 L48 38 L74 28 L100 39 L126 32 L152 40 L182 30 L212 39 L240 32 V56 H0 Z" opacity=".55" />
    <path className="ta-sea" d="M0 36 H240 V56 H0 Z" />
    <g className="ta-stroke" strokeOpacity=".65">
      <path d="M6 41 q9 -4 18 0 t18 0 t18 0 t18 0 t18 0 t18 0 t18 0 t18 0 t18 0 t18 0" />
      <path d="M0 47 q10 -4 20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0" />
      <path d="M12 53 q9 -3 18 0 t18 0 t18 0 t18 0 t18 0 t18 0 t18 0 t18 0" />
    </g>
    <ellipse className="ta-glow" cx="164" cy="42" rx="14" ry="3" />
  </>
}

function Frost() {
  return <>
    <circle className="ta-glow" cx="58" cy="15" r="20" />
    <circle className="ta-orb" cx="58" cy="15" r="7" />
    <path className="ta-mid" d="M62 56 L106 20 L138 46 L156 34 L196 56 Z" />
    <path className="ta-far" d="M126 56 L174 12 L208 44 L222 34 L240 56 Z" />
    <path className="ta-stroke" strokeOpacity=".5" d="M174 12 L168 23 M106 20 L114 29 M138 46 L132 41" />
    <path className="ta-near" d="M0 56 L34 44 L68 52 L104 40 L142 54 L186 46 L222 54 L240 50 V56 Z" />
    <g className="ta-ink" opacity=".55">
      <circle cx="164" cy="8" r="1" /><circle cx="196" cy="16" r=".8" />
      <circle cx="140" cy="12" r=".8" /><circle cx="88" cy="10" r=".9" /><circle cx="24" cy="24" r=".8" />
    </g>
  </>
}

function Bloom() {
  return <>
    <circle className="ta-glow" cx="62" cy="15" r="20" />
    <circle className="ta-orb" cx="62" cy="15" r="8" />
    <path className="ta-far" d="M0 44 Q56 30 112 42 T240 38 V56 H0 Z" />
    <path className="ta-mid" d="M0 50 Q70 38 140 48 T240 44 V56 H0 Z" />
    <path className="ta-near" d="M0 56 Q50 47 110 53 T240 52 V56 Z" />
    <path className="ta-stroke-dim" strokeOpacity=".7" d="M240 6 Q204 10 180 24 M214 9 Q198 17 192 27" />
    <g className="ta-orb">
      <circle cx="196" cy="12" r="5" /><circle cx="178" cy="22" r="4" /><circle cx="214" cy="18" r="3.4" />
    </g>
    <g className="ta-ink" opacity=".45">
      <circle cx="196" cy="12" r="1.4" /><circle cx="178" cy="22" r="1.2" /><circle cx="214" cy="18" r="1" />
    </g>
  </>
}

function Arch() {
  return <>
    <circle className="ta-glow" cx="120" cy="32" r="24" />
    <path className="ta-far" d="M0 46 Q60 36 120 44 T240 40 V56 H0 Z" />
    <path className="ta-near" d="M84 56 V28 Q84 10 104 10 H136 Q156 10 156 28 V56 Z" />
    <path className="ta-void" d="M92 56 V30 Q92 18 104 18 H136 Q148 18 148 30 V56 Z" />
    <circle className="ta-orb" cx="120" cy="32" r="7" />
    <g className="ta-stroke-dim" strokeOpacity=".55">
      <path d="M120 18 V56 M92 40 H148 M92 48 H148" />
    </g>
    <path className="ta-front" d="M0 56 V51 Q40 46 76 52 L164 52 Q200 46 240 51 V56 Z" />
  </>
}

function Cosmos() {
  return <>
    <Stars points={[[22, 10, 0.6], [48, 22, 0.45], [70, 8, 0.5], [96, 18, 0.4], [120, 8, 0.55], [142, 20, 0.4], [216, 10, 0.5], [230, 22, 0.4], [200, 42, 0.35], [36, 38, 0.4], [84, 32, 0.3]]} />
    <circle className="ta-glow" cx="168" cy="26" r="26" />
    <circle className="ta-orb-soft" cx="168" cy="26" r="13" />
    <path className="ta-stroke-dim" strokeOpacity=".5" d="M156 22 q12 -4 24 0 M155 30 q13 4 26 0" />
    <ellipse className="ta-stroke" cx="168" cy="26" rx="26" ry="6" transform="rotate(-14 168 26)" strokeOpacity=".8" />
    <circle className="ta-glow" cx="52" cy="16" r="8" />
    <circle className="ta-orb" cx="52" cy="16" r="4" />
    <path className="ta-near" d="M0 56 V50 Q80 42 160 50 T240 48 V56 Z" />
  </>
}

function Signal() {
  return <>
    <circle className="ta-mid" cx="176" cy="28" r="22" />
    <circle className="ta-stroke-ink" cx="176" cy="28" r="15" strokeOpacity=".25" />
    <circle className="ta-stroke-ink" cx="176" cy="28" r="9" strokeOpacity=".25" />
    <circle className="ta-orb" cx="176" cy="28" r="5" />
    <g className="ta-stroke" strokeOpacity=".75">
      <path d="M26 10 Q38 28 26 46" />
      <path d="M42 5 Q58 28 42 51" />
      <path d="M58 0 Q78 28 58 56" />
    </g>
    <g className="ta-accent" opacity=".9">
      <rect x="14" y="34" width="4" height="18" rx="1" />
      <rect x="90" y="32" width="4" height="14" rx="1" />
      <rect x="98" y="27" width="4" height="19" rx="1" />
      <rect x="106" y="35" width="4" height="11" rx="1" />
      <rect x="114" y="30" width="4" height="16" rx="1" />
    </g>
  </>
}

function Pixel() {
  return <>
    <rect className="ta-glow" x="152" y="2" width="38" height="38" />
    <rect className="ta-orb" x="162" y="12" width="18" height="18" />
    <rect className="ta-accent" x="168" y="0" width="6" height="7" opacity=".7" />
    <rect className="ta-accent" x="150" y="18" width="7" height="6" opacity=".7" />
    <rect className="ta-accent" x="185" y="18" width="7" height="6" opacity=".7" />
    <g className="ta-ink" opacity=".5">
      <rect x="30" y="10" width="2.4" height="2.4" /><rect x="76" y="18" width="2.4" height="2.4" />
      <rect x="112" y="6" width="2.4" height="2.4" /><rect x="210" y="24" width="2.4" height="2.4" />
      <rect x="20" y="26" width="2.4" height="2.4" />
    </g>
    <path className="ta-far" d="M0 44 H22 V38 H44 V32 H70 V38 H94 V44 H128 V40 H158 V44 H188 V36 H214 V42 H240 V56 H0 Z" />
    <path className="ta-mid" d="M0 56 V48 H40 V44 H84 V50 H130 V44 H176 V50 H216 V46 H240 V56 Z" />
    <path className="ta-near" d="M0 56 V52 H64 V50 H128 V53 H192 V50 H240 V56 Z" />
  </>
}

function sceneFor(id: ThemeId) {
  switch (SCENE_BY_THEME[id]) {
    case 'peaks': return <Peaks />
    case 'eclipse': return <Eclipse />
    case 'castle': return <Castle />
    case 'city-tokyo': return <CityTokyo />
    case 'city-cyber': return <CityCyber />
    case 'grid': return <GridLab />
    case 'pines': return <Pines />
    case 'meadow': return <Meadow />
    case 'waves': return <Waves />
    case 'frost': return <Frost />
    case 'bloom': return <Bloom />
    case 'arch': return <Arch />
    case 'cosmos': return <Cosmos />
    case 'signal': return <Signal />
    case 'pixel': return <Pixel />
  }
}

export function ThemeArtwork({ themeId }: { themeId: ThemeId }) {
  return <svg
    className="theme-art"
    viewBox="0 0 240 56"
    preserveAspectRatio="xMidYMid slice"
    role="presentation"
    aria-hidden="true"
    focusable="false"
  >
    {sceneFor(themeId)}
  </svg>
}
