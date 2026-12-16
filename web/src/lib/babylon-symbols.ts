import {
  Color3,
  Mesh,
  MeshBuilder,
  PBRMetallicRoughnessMaterial,
  Scene,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import type { SpecialSymbolsConfig, SymbolId } from './slot-types';

export interface ProceduralSymbolHandle {
  root: TransformNode;
  setSymbol: (symbolId: SymbolId) => void;
  setHighlight: (highlighted: boolean) => void;
  setDimmed: (dimmed: boolean) => void;
  tick: (elapsedSeconds: number) => void;
  dispose: () => void;
}

interface SymbolStyle {
  baseColor: string;
  emissiveColor: string;
  metallic: number;
  roughness: number;
}

const SYMBOL_STYLES: Record<number, SymbolStyle> = {
  1: { baseColor: '#1e1b4b', emissiveColor: '#4c1d95', metallic: 0.25, roughness: 0.35 }, // Top Hat
  2: { baseColor: '#fbbf24', emissiveColor: '#78350f', metallic: 0.85, roughness: 0.22 }, // Golden Key
  3: { baseColor: '#38bdf8', emissiveColor: '#0369a1', metallic: 0.45, roughness: 0.2 }, // Shooting Star
  4: { baseColor: '#f97316', emissiveColor: '#7c2d12', metallic: 0.8, roughness: 0.25 }, // Lucky Penny
  5: { baseColor: '#cbd5e1', emissiveColor: '#334155', metallic: 0.9, roughness: 0.18 }, // Horseshoe
  6: { baseColor: '#f472b6', emissiveColor: '#831843', metallic: 0.4, roughness: 0.25 }, // Unicorn
  7: { baseColor: '#ef4444', emissiveColor: '#7f1d1d', metallic: 0.5, roughness: 0.2 }, // Lucky Seven
  8: { baseColor: '#facc15', emissiveColor: '#713f12', metallic: 0.75, roughness: 0.22 }, // Pot of Gold
  9: { baseColor: '#22c55e', emissiveColor: '#14532d', metallic: 0.45, roughness: 0.22 }, // Four-Leaf Clover (Wild)
  10: { baseColor: '#d97706', emissiveColor: '#92400e', metallic: 0.65, roughness: 0.25 }, // Golden Acorn (Scatter)
  11: { baseColor: '#10b981', emissiveColor: '#065f46', metallic: 0.5, roughness: 0.2 }, // Mystery Charm Box (Bonus)
};

function createMaterial(
  name: string,
  style: SymbolStyle,
  scene: Scene
): PBRMetallicRoughnessMaterial {
  const mat = new PBRMetallicRoughnessMaterial(name, scene);
  mat.transparencyMode = PBRMetallicRoughnessMaterial.MATERIAL_ALPHABLEND;
  mat.baseColor = Color3.FromHexString(style.baseColor);
  mat.emissiveColor = Color3.FromHexString(style.emissiveColor).scale(0.35);
  mat.metallic = style.metallic;
  mat.roughness = style.roughness;
  return mat;
}

function buildSymbolParts(
  prefix: string,
  symbolId: SymbolId,
  parent: TransformNode,
  mainMat: PBRMetallicRoughnessMaterial,
  accentMat: PBRMetallicRoughnessMaterial,
  scene: Scene
): Mesh[] {
  const meshes: Mesh[] = [];

  const attach = (m: Mesh, mat: PBRMetallicRoughnessMaterial = mainMat) => {
    m.parent = parent;
    m.material = mat;
    meshes.push(m);
    return m;
  };

  switch (symbolId) {
    case 1: {
      // Top Hat
      const brim = attach(
        MeshBuilder.CreateCylinder(`${prefix}_brim`, { diameter: 1.15, height: 0.08, tessellation: 24 }, scene)
      );
      brim.position.y = -0.25;

      const crown = attach(
        MeshBuilder.CreateCylinder(`${prefix}_crown`, { diameterTop: 0.78, diameterBottom: 0.7, height: 0.65, tessellation: 24 }, scene)
      );
      crown.position.y = 0.1;

      const band = attach(
        MeshBuilder.CreateCylinder(`${prefix}_band`, { diameter: 0.75, height: 0.12, tessellation: 24 }, scene),
        accentMat
      );
      band.position.y = -0.14;
      break;
    }

    case 2: {
      // Golden Key
      const bow = attach(
        MeshBuilder.CreateTorus(`${prefix}_bow`, { diameter: 0.5, thickness: 0.14, tessellation: 20 }, scene)
      );
      bow.position.y = 0.28;

      const shaft = attach(
        MeshBuilder.CreateCylinder(`${prefix}_shaft`, { diameter: 0.12, height: 0.7, tessellation: 12 }, scene)
      );
      shaft.position.y = -0.18;

      const tooth1 = attach(
        MeshBuilder.CreateBox(`${prefix}_t1`, { width: 0.22, height: 0.1, depth: 0.1 }, scene)
      );
      tooth1.position.set(0.12, -0.42, 0);

      const tooth2 = attach(
        MeshBuilder.CreateBox(`${prefix}_t2`, { width: 0.18, height: 0.1, depth: 0.1 }, scene)
      );
      tooth2.position.set(0.1, -0.26, 0);
      break;
    }

    case 3: {
      // Shooting Star
      const core = attach(
        MeshBuilder.CreatePolyhedron(`${prefix}_starA`, { type: 1, size: 0.52 }, scene)
      );
      core.rotation.z = Math.PI / 4;

      const cross = attach(
        MeshBuilder.CreatePolyhedron(`${prefix}_starB`, { type: 1, size: 0.52 }, scene),
        accentMat
      );
      cross.rotation.y = Math.PI / 4;
      break;
    }

    case 4: {
      // Lucky Penny
      const coin = attach(
        MeshBuilder.CreateCylinder(`${prefix}_coin`, { diameter: 1.05, height: 0.16, tessellation: 28 }, scene)
      );
      coin.rotation.x = Math.PI / 2;

      const rim = attach(
        MeshBuilder.CreateTorus(`${prefix}_rim`, { diameter: 0.85, thickness: 0.08, tessellation: 28 }, scene),
        accentMat
      );
      rim.position.z = 0.07;
      break;
    }

    case 5: {
      // Horseshoe
      const arch = attach(
        MeshBuilder.CreateTorus(`${prefix}_shoe`, { diameter: 0.9, thickness: 0.22, tessellation: 24 }, scene)
      );
      arch.scaling.y = 1.15;

      const capL = attach(
        MeshBuilder.CreateBox(`${prefix}_capL`, { width: 0.24, height: 0.24, depth: 0.24 }, scene),
        accentMat
      );
      capL.position.set(-0.36, -0.36, 0);

      const capR = attach(
        MeshBuilder.CreateBox(`${prefix}_capR`, { width: 0.24, height: 0.24, depth: 0.24 }, scene),
        accentMat
      );
      capR.position.set(0.36, -0.36, 0);
      break;
    }

    case 6: {
      // Unicorn
      const crest = attach(
        MeshBuilder.CreatePolyhedron(`${prefix}_crest`, { type: 3, size: 0.46 }, scene)
      );
      crest.position.y = -0.14;

      const horn = attach(
        MeshBuilder.CreateCylinder(`${prefix}_horn`, { diameterTop: 0.03, diameterBottom: 0.22, height: 0.62, tessellation: 16 }, scene),
        accentMat
      );
      horn.position.set(0.08, 0.34, 0);
      horn.rotation.z = -0.25;
      break;
    }
// babylon-symbols.ts - Part 2 of 2

    case 7: {
      // Lucky Seven
      const topBar = attach(
        MeshBuilder.CreateBox(`${prefix}_top`, { width: 0.78, height: 0.22, depth: 0.26 }, scene)
      );
      topBar.position.set(0, 0.36, 0);

      const stem = attach(
        MeshBuilder.CreateBox(`${prefix}_stem`, { width: 0.24, height: 0.86, depth: 0.26 }, scene)
      );
      stem.position.set(0.06, -0.04, 0);
      stem.rotation.z = -0.38;

      const trim = attach(
        MeshBuilder.CreateBox(`${prefix}_trim`, { width: 0.84, height: 0.07, depth: 0.3 }, scene),
        accentMat
      );
      trim.position.set(0, 0.48, 0);
      break;
    }

    case 8: {
      // Pot of Gold
      const pot = attach(
        MeshBuilder.CreateSphere(`${prefix}_pot`, { diameter: 0.96, segments: 20 }, scene)
      );
      pot.position.y = -0.12;
      pot.scaling.y = 0.85;

      const lip = attach(
        MeshBuilder.CreateTorus(`${prefix}_lip`, { diameter: 0.74, thickness: 0.14, tessellation: 20 }, scene)
      );
      lip.rotation.x = Math.PI / 2;
      lip.position.y = 0.22;

      const gold = attach(
        MeshBuilder.CreateSphere(`${prefix}_gold`, { diameter: 0.66, segments: 14 }, scene),
        accentMat
      );
      gold.position.y = 0.26;
      gold.scaling.y = 0.55;
      break;
    }

    case 9: {
      // Four-Leaf Clover (Wild)
      const offsets = Array.of(
        Array.of(-0.24, 0.24),
        Array.of(0.24, 0.24),
        Array.of(-0.24, -0.24),
        Array.of(0.24, -0.24)
      );
      offsets.forEach(([ox, oy], idx) => {
        const leaf = attach(
          MeshBuilder.CreateSphere(`${prefix}_leaf_${idx}`, { diameter: 0.48, segments: 16 }, scene)
        );
        leaf.position.set(ox, oy, 0);
        leaf.scaling.z = 0.45;
      });
      const center = attach(
        MeshBuilder.CreateSphere(`${prefix}_center`, { diameter: 0.24, segments: 12 }, scene),
        accentMat
      );
      center.position.z = 0.08;
      break;
    }

    case 10: {
      // Golden Acorn (Scatter)
      const nut = attach(
        MeshBuilder.CreateSphere(`${prefix}_nut`, { diameter: 0.78, segments: 18 }, scene)
      );
      nut.position.y = -0.12;
      nut.scaling.set(0.88, 1.12, 0.88);

      const cap = attach(
        MeshBuilder.CreateSphere(`${prefix}_cap`, { diameter: 0.88, slice: 0.5, segments: 18 }, scene),
        accentMat
      );
      cap.position.y = 0.06;

      const stem = attach(
        MeshBuilder.CreateCylinder(`${prefix}_stem`, { diameter: 0.1, height: 0.24, tessellation: 10 }, scene),
        accentMat
      );
      stem.position.y = 0.5;
      break;
    }

    case 11: {
      // Mystery Charm Gift Box (Bonus)
      attach(MeshBuilder.CreateBox(`${prefix}_box`, { size: 0.82 }, scene));

      attach(
        MeshBuilder.CreateBox(`${prefix}_ribX`, { width: 0.86, height: 0.86, depth: 0.18 }, scene),
        accentMat
      );
      attach(
        MeshBuilder.CreateBox(`${prefix}_ribZ`, { width: 0.18, height: 0.86, depth: 0.86 }, scene),
        accentMat
      );

      const bow = attach(
        MeshBuilder.CreateTorus(`${prefix}_bow`, { diameter: 0.42, thickness: 0.12, tessellation: 16 }, scene),
        accentMat
      );
      bow.position.y = 0.48;
      break;
    }

    default: {
      // Generic faceted gem fallback for custom symbol IDs
      attach(MeshBuilder.CreatePolyhedron(`${prefix}_gem`, { type: 2, size: 0.56 }, scene));
      break;
    }
  }

  return meshes;
}

export function createProceduralSymbol(
  name: string,
  initialSymbolId: SymbolId,
  specials: SpecialSymbolsConfig,
  position: Vector3,
  parent: TransformNode,
  scene: Scene
): ProceduralSymbolHandle {
  const root = new TransformNode(name, scene);
  root.parent = parent;
  root.position.copyFrom(position);

  const visualContainer = new TransformNode(`${name}_Visual`, scene);
  visualContainer.parent = root;
  visualContainer.rotation.set(0.22, 0.35, 0);

  let currentSymbol = initialSymbolId;
  let highlighted = false;
  let dimmed = false;

  const getStyle = (sym: SymbolId): SymbolStyle => {
    if (SYMBOL_STYLES[sym]) return SYMBOL_STYLES[sym];
    if (sym === specials.wild) return SYMBOL_STYLES[9];
    if (sym === specials.scatter) return SYMBOL_STYLES[10];
    if (sym === specials.bonus) return SYMBOL_STYLES[11];
    return { baseColor: '#94a3b8', emissiveColor: '#334155', metallic: 0.3, roughness: 0.4 };
  };

  const mainMat = createMaterial(`${name}_MainMat`, getStyle(currentSymbol), scene);
  const accentMat = createMaterial(
    `${name}_AccentMat`,
    { baseColor: '#fde047', emissiveColor: '#ca8a04', metallic: 0.85, roughness: 0.2 },
    scene
  );

  let meshes = buildSymbolParts(name, currentSymbol, visualContainer, mainMat, accentMat, scene);

  const syncMaterialState = () => {
    const style = getStyle(currentSymbol);
    mainMat.baseColor = Color3.FromHexString(style.baseColor);
    mainMat.metallic = style.metallic;
    mainMat.roughness = style.roughness;

    const emissiveFactor = highlighted ? 1.15 : 0.35;
    mainMat.emissiveColor = Color3.FromHexString(
      highlighted ? '#ffffff' : style.emissiveColor
    ).scale(emissiveFactor);
    accentMat.emissiveColor = Color3.FromHexString('#fde047').scale(highlighted ? 1.1 : 0.4);

    const alpha = dimmed ? 0.3 : 1.0;
    mainMat.alpha = alpha;
    accentMat.alpha = alpha;

    if (!highlighted) {
      visualContainer.scaling.setAll(1);
    }
  };

  syncMaterialState();

  return {
    root,
    setSymbol: (symbolId: SymbolId) => {
      if (symbolId === currentSymbol) return;
      meshes.forEach((m) => m.dispose());
      currentSymbol = symbolId;
      meshes = buildSymbolParts(name, currentSymbol, visualContainer, mainMat, accentMat, scene);
      syncMaterialState();
    },
    setHighlight: (next: boolean) => {
      if (highlighted === next) return;
      highlighted = next;
      syncMaterialState();
    },
    setDimmed: (next: boolean) => {
      if (dimmed === next) return;
      dimmed = next;
      syncMaterialState();
    },
    tick: (elapsedSeconds: number) => {
      if (highlighted) {
        const pulse = 1.08 + Math.sin(elapsedSeconds * 7) * 0.08;
        visualContainer.scaling.setAll(pulse);
        visualContainer.rotation.y = 0.35 + Math.sin(elapsedSeconds * 4) * 0.25;
      } else {
        visualContainer.rotation.y = 0.35;
      }
    },
    dispose: () => {
      meshes.forEach((m) => m.dispose());
      mainMat.dispose();
      accentMat.dispose();
      visualContainer.dispose();
      root.dispose();
    },
  };
}
