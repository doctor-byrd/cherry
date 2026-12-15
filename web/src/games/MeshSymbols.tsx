/**
 * Procedural symbol meshes — the Babylon.js replacement for the legacy
 * cloned-FBX symbol entities (`slotMachineLogic.buildSymbols` /
 * `removeSymbols` in archive/lucky-charms-playcanvas-script.js).
 *
 * Convention in this repo (see R3FTest.stories.tsx): every asset is
 * generated at runtime for local testing; nothing is fetched over the network. Each symbol id
 * from a theme pack's reel strips maps to one of these small meshes, so a
 * new theme can reuse or override the visual registry freely.
 */
import {
  Color3,
  Mesh,
  MeshBuilder,
  PBRMetallicRoughnessMaterial,
  Scene,
  TransformNode,
  Vector3,
} from '@babylonjs/core';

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
function buildSymbolGeometry(name: string, symbol: number, scene: Scene): Mesh {
  switch (symbol) {
    case 1: // octahedron
      return MeshBuilder.CreatePolyhedron(name, { type: 1, size: 0.62 }, scene);
    case 2: // icosahedron
      return MeshBuilder.CreatePolyhedron(name, { type: 3, size: 0.58 }, scene);
    case 3: // dodecahedron
      return MeshBuilder.CreatePolyhedron(name, { type: 2, size: 0.56 }, scene);
    case 4: // four-leaf clover stand-in: ring (Three torus radius 0.42, tube 0.16)
      return MeshBuilder.CreateTorus(
        name,
        { diameter: 0.84, thickness: 0.32, tessellation: 24 },
        scene
      );
    case 5: // horseshoe stand-in (Three torusKnot radius 0.34, tube 0.12, p=2, q=3)
      return MeshBuilder.CreateTorusKnot(
        name,
        { radius: 0.34, tube: 0.12, radialSegments: 64, tubularSegments: 8, p: 2, q: 3 },
        scene
      );
    case 6:
      return MeshBuilder.CreateBox(name, { width: 0.8, height: 0.8, depth: 0.35 }, scene);
    case 7: // wishbone stand-in: tetrahedron
      return MeshBuilder.CreatePolyhedron(name, { type: 0, size: 0.72 }, scene);
    case 8:
      return MeshBuilder.CreateSphere(name, { diameter: 1.1, segments: 24 }, scene);
    case 9: // wild (Three torus radius 0.45, tube 0.2)
      return MeshBuilder.CreateTorus(
        name,
        { diameter: 0.9, thickness: 0.4, tessellation: 32 },
        scene
      );
    case 10: // scatter — subdivided dodecahedron / geodesic star-like
      return MeshBuilder.CreateGeodesic(name, { m: 2, n: 0, size: 0.6 }, scene);
    case 11: // bonus — gift-box-like
      return MeshBuilder.CreateBox(name, { size: 0.85 }, scene);
    default: // capsule (Three radius 0.35, length 0.5 -> total height 1.2)
      return MeshBuilder.CreateCapsule(
        name,
        { radius: 0.35, height: 1.2, tessellation: 12, subdivisions: 4 },
        scene
      );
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

export interface SymbolMeshUpdateProps {
  symbol: number;
  specials: { wild: number; scatter: number; bonus: number };
  overrides?: Record<number, SymbolVisual>;
  /** Part of the currently-highlighted winning payline. */
  highlight?: boolean;
  /** Dimmed while other lines are being highlighted. */
  dim?: boolean;
}

export interface CreateSymbolMeshOptions extends SymbolMeshUpdateProps {
  name: string;
  parent: TransformNode;
  position: Vector3;
}

export interface SymbolMeshController {
  update: (props: SymbolMeshUpdateProps) => void;
  dispose: () => void;
}

/** One visible cell on the reel window. Pure Babylon.js mesh — no PlayCanvas entity refs. */
export function createSymbolMesh(
  scene: Scene,
  options: CreateSymbolMeshOptions
): SymbolMeshController {
  const { name, parent, position } = options;

  const group = new TransformNode(name, scene);
  group.parent = parent;
  group.position.copyFrom(position);

  const material = new PBRMetallicRoughnessMaterial(`${name}_Mat`, scene);
  material.transparencyMode = PBRMetallicRoughnessMaterial.MATERIAL_ALPHABLEND;

  let currentSymbol = options.symbol;
  let mesh = buildSymbolGeometry(`${name}_Mesh`, currentSymbol, scene);
  mesh.parent = group;
  mesh.rotation.set(0.4, 0.6, 0);
  mesh.material = material;

  const applyProps = (props: SymbolMeshUpdateProps) => {
    const { symbol, specials, overrides, highlight = false, dim = false } = props;

    // Rebuild geometry only when the symbol id actually changes
    if (symbol !== currentSymbol) {
      mesh.dispose();
      currentSymbol = symbol;
      mesh = buildSymbolGeometry(`${name}_Mesh`, currentSymbol, scene);
      mesh.parent = group;
      mesh.rotation.set(0.4, 0.6, 0);
      mesh.material = material;
    }

    const v = getSymbolVisual(symbol, specials, overrides);
    material.baseColor = Color3.FromHexString(v.color);
    material.metallic = v.metalness ?? 0.25;
    material.roughness = v.roughness ?? 0.4;

    const emissiveHex = highlight ? '#ffffff' : (v.emissive ?? '#000000');
    const emissiveIntensity = highlight ? 0.55 : 0.25;
    material.emissiveColor = Color3.FromHexString(emissiveHex).scale(emissiveIntensity);

    material.alpha = dim ? 0.35 : 1;
  };

  applyProps(options);

  return {
    update: applyProps,
    dispose: () => {
      mesh.dispose();
      material.dispose();
      group.dispose();
    },
  };
}
