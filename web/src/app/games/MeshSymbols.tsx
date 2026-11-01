/**
 * Procedural symbol meshes — the Three.js replacement for the legacy
 * cloned-FBX symbol entities (`slotMachineLogic.buildSymbols` /
 * `removeSymbols` in archive/lucky-charms-playcanvas-script.js).
 *
 * Convention in this repo (see R3FTest.stories.tsx): every asset is
 * generated at runtime for local testing; nothing is fetched over the network. Each symbol id
 * from a theme pack's reel strips maps to one of these small meshes, so a
 * new theme can reuse or override the visual registry freely.
 */

export interface SymbolVisual {
  color: string;
  emissive?: string;
  metalness?: number;
  roughness?: number;
}

/** Fallback palette for symbols a theme doesn't style explicitly. */
const DEFAULT_PALETTE: Record<number, SymbolVisual> = {
  1: { color: '#f43f5e', roughness: 0.35 }, // ruby
  2: { color: '#a78bfa', roughness: 0.35 }, // amethyst
  3: { color: '#22d3ee', roughness: 0.35 }, // sapphire-cyan
  4: { color: '#4ade80', roughness: 0.4 }, // emerald
  5: { color: '#facc15', roughness: 0.3 }, // citrine
  6: { color: '#fb923c', roughness: 0.35 }, // orange
  7: { color: '#f472b6', roughness: 0.3 }, // pink
  8: { color: '#60a5fa', roughness: 0.3 }, // blue
};

const WILD_VISUAL: SymbolVisual = {
  color: '#e2e8f0',
  emissive: '#7c3aed',
  metalness: 0.6,
  roughness: 0.2,
};
const SCATTER_VISUAL: SymbolVisual = {
  color: '#fbbf24',
  emissive: '#b45309',
  metalness: 0.4,
  roughness: 0.25,
};
const BONUS_VISUAL: SymbolVisual = {
  color: '#34d399',
  emissive: '#065f46',
  metalness: 0.5,
  roughness: 0.2,
};

/** Geometry per symbol id — mirrors legacy variety (gems, clovers, horseshoes…). */
function SymbolGeometry({ symbol }: { symbol: number }) {
  switch (symbol) {
    case 1:
      return <octahedronGeometry args={[0.62, 0]} />;
    case 2:
      return <icosahedronGeometry args={[0.58, 0]} />;
    case 3:
      return <dodecahedronGeometry args={[0.56, 0]} />;
    case 4: // four-leaf clover stand-in: ring
      return <torusGeometry args={[0.42, 0.16, 12, 24]} />;
    case 5: // horseshoe stand-in
      return <torusKnotGeometry args={[0.34, 0.12, 64, 8, 2, 3]} />;
    case 6:
      return <boxGeometry args={[0.8, 0.8, 0.35]} />;
    case 7: // wishbone stand-in
      return <tetrahedronGeometry args={[0.72, 0]} />;
    case 8:
      return <sphereGeometry args={[0.55, 24, 24]} />;
    case 9: // wild
      return <torusGeometry args={[0.45, 0.2, 16, 32]} />;
    case 10: // scatter — star-like
      return <dodecahedronGeometry args={[0.6, 1]} />;
    case 11: // bonus — gift-box-like
      return <boxGeometry args={[0.85, 0.85, 0.85]} />;
    default:
      return <capsuleGeometry args={[0.35, 0.5, 4, 12]} />;
  }
}

export function getSymbolVisual(
  symbol: number,
  specials: { wild: number; scatter: number; bonus: number },
  overrides?: Record<number, SymbolVisual>
): SymbolVisual {
  if (overrides?.[symbol]) return overrides[symbol];
  if (symbol === specials.wild) return WILD_VISUAL;
  if (symbol === specials.scatter) return SCATTER_VISUAL;
  if (symbol === specials.bonus) return BONUS_VISUAL;
  return DEFAULT_PALETTE[symbol] ?? { color: '#94a3b8' };
}

interface SymbolMeshProps {
  symbol: number;
  position: [number, number, number];
  specials: { wild: number; scatter: number; bonus: number };
  overrides?: Record<number, SymbolVisual>;
  /** Part of the currently-highlighted winning payline. */
  highlight?: boolean;
  /** Dimmed while other lines are being highlighted. */
  dim?: boolean;
}

/** One visible cell on the reel window. Pure mesh — no PlayCanvas entity refs. */
export function SymbolMesh({
  symbol,
  position,
  specials,
  overrides,
  highlight = false,
  dim = false,
}: SymbolMeshProps) {
  const v = getSymbolVisual(symbol, specials, overrides);
  return (
    <group position={position}>
      <mesh rotation={[0.4, 0.6, 0]}>
        <SymbolGeometry symbol={symbol} />
        <meshStandardMaterial
          color={v.color}
          metalness={v.metalness ?? 0.25}
          roughness={v.roughness ?? 0.4}
          emissive={highlight ? '#ffffff' : (v.emissive ?? '#000000')}
          emissiveIntensity={highlight ? 0.55 : 0.25}
          transparent
          opacity={dim ? 0.35 : 1}
        />
      </mesh>
    </group>
  );
}
