// galacean-symbols.ts
import {
  Color,
  Engine,
  Entity,
  MeshRenderer,
  ModelMesh,
  PBRMaterial,
  PrimitiveMesh,
  Vector3,
  VertexElement,
  VertexElementFormat,
} from '@galacean/engine';
import type { SpecialSymbolsConfig, SymbolId } from './slot-types';

export interface GalaceanProceduralSymbolHandle {
  root: Entity;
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

const RAD2DEG = 180 / Math.PI;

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

function hexToColor(hex: string, alpha = 1): Color {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return new Color(r, g, b, alpha);
}

function createMaterial(style: SymbolStyle, engine: Engine): PBRMaterial {
  const mat = new PBRMaterial(engine);
  mat.isTransparent = true;
  mat.baseColor = hexToColor(style.baseColor, 1);
  mat.emissiveColor = hexToColor(style.emissiveColor, 1).scale(0.35);
  mat.metallic = style.metallic;
  mat.roughness = style.roughness;
  return mat;
}

/**
 * Builds a flat-shaded faceted polyhedron (octahedron / icosahedron) matching Babylon CreatePolyhedron.
 */
function createPolyhedronMesh(engine: Engine, radius: number, detail: 'octahedron' | 'icosahedron'): ModelMesh {
  const t = (1 + Math.sqrt(5)) / 2;

  const rawVerts: [number, number, number][] =
    detail === 'octahedron'
      ? [
          [1, 0, 0],
          [-1, 0, 0],
          [0, 1, 0],
          [0, -1, 0],
          [0, 0, 1],
          [0, 0, -1],
        ]
      : [
          [-1, t, 0],
          [1, t, 0],
          [-1, -t, 0],
          [1, -t, 0],
          [0, -1, t],
          [0, 1, t],
          [0, -1, -t],
          [0, 1, -t],
          [t, 0, -1],
          [t, 0, 1],
          [-t, 0, -1],
          [-t, 0, 1],
        ];

  const faces: [number, number, number][] =
    detail === 'octahedron'
      ? [
          [0, 2, 4],
          [4, 2, 1],
          [1, 2, 5],
          [5, 2, 0],
          [4, 3, 0],
          [1, 3, 4],
          [5, 3, 1],
          [0, 3, 5],
        ]
      : [
          [0, 11, 5],
          [0, 5, 1],
          [0, 1, 7],
          [0, 7, 10],
          [0, 10, 11],
          [1, 5, 9],
          [5, 11, 4],
          [11, 10, 2],
          [10, 7, 6],
          [7, 1, 8],
          [3, 9, 4],
          [3, 4, 2],
          [3, 2, 6],
          [3, 6, 8],
          [3, 8, 9],
          [4, 9, 5],
          [2, 4, 11],
          [6, 2, 10],
          [8, 6, 7],
          [9, 8, 1],
        ];

  const normVerts = rawVerts.map(([x, y, z]) => {
    const len = Math.hypot(x, y, z);
    return new Vector3((x / len) * radius, (y / len) * radius, (z / len) * radius);
  });

  const positions: Vector3[] = [];
  const normals: Vector3[] = [];
  const indices: number[] = [];

  faces.forEach(([ia, ib, ic], fIdx) => {
    const a = normVerts[ia];
    const b = normVerts[ib];
    const c = normVerts[ic];

    const ab = new Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
    const ac = new Vector3(c.x - a.x, c.y - a.y, c.z - a.z);
    const n = new Vector3();
    Vector3.cross(ab, ac, n);
    n.normalize();

    positions.push(a.clone(), b.clone(), c.clone());
    normals.push(n.clone(), n.clone(), n.clone());
    const base = fIdx * 3;
    indices.push(base, base + 1, base + 2);
  });

  const mesh = new ModelMesh(engine);
  mesh.setPositions(positions);
  mesh.setNormals(normals);
  mesh.setIndices(new Uint16Array(indices));
  mesh.addSubMesh(0, indices.length);
  mesh.uploadData(true);
  return mesh;
}

/**
 * Builds a top hemisphere dome matching Babylon CreateSphere({ diameter, slice: 0.5 }).
 */
function createHemisphereMesh(engine: Engine, radius: number, segments = 18): ModelMesh {
  const rings = Math.max(4, Math.floor(segments / 2));
  const positions: Vector3[] = [];
  const normals: Vector3[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rings; r++) {
    const phi = (r / rings) * (Math.PI / 2); // 0 (top pole) to PI/2 (equator)
    const y = Math.cos(phi) * radius;
    const ringRadius = Math.sin(phi) * radius;

    for (let s = 0; s <= segments; s++) {
      const theta = (s / segments) * Math.PI * 2;
      const x = Math.cos(theta) * ringRadius;
      const z = Math.sin(theta) * ringRadius;
      positions.push(new Vector3(x, y, z));
      const n = new Vector3(x, y, z).normalize();
      normals.push(n);
    }
  }

  const stride = segments + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segments; s++) {
      const i0 = r * stride + s;
      const i1 = i0 + 1;
      const i2 = (r + 1) * stride + s;
      const i3 = i2 + 1;
      indices.push(i0, i2, i1, i1, i2, i3);
    }
  }

  const mesh = new ModelMesh(engine);
  mesh.setPositions(positions);
  mesh.setNormals(normals);
  mesh.setIndices(new Uint16Array(indices));
  mesh.addSubMesh(0, indices.length);
  mesh.uploadData(true);
  return mesh;
}

function buildSymbolParts(
  prefix: string,
  symbolId: SymbolId,
  parent: Entity,
  mainMat: PBRMaterial,
  accentMat: PBRMaterial,
  engine: Engine
): Entity[] {
  const entities: Entity[] = [];

  const attach = (
    partName: string,
    mesh: ModelMesh,
    mat: PBRMaterial = mainMat
  ): Entity => {
    const child = parent.createChild(partName);
    const renderer = child.addComponent(MeshRenderer);
    renderer.mesh = mesh;
    renderer.setMaterial(mat);
    entities.push(child);
    return child;
  };

  switch (symbolId) {
    case 1: {
      // Top Hat
      const brim = attach(
        `${prefix}_brim`,
        PrimitiveMesh.createCylinder(engine, 1.15 / 2, 1.15 / 2, 0.08, 24)
      );
      brim.transform.position.y = -0.25;

      const crown = attach(
        `${prefix}_crown`,
        PrimitiveMesh.createCylinder(engine, 0.78 / 2, 0.7 / 2, 0.65, 24)
      );
      crown.transform.position.y = 0.1;

      const band = attach(
        `${prefix}_band`,
        PrimitiveMesh.createCylinder(engine, 0.75 / 2, 0.75 / 2, 0.12, 24),
        accentMat
      );
      band.transform.position.y = -0.14;
      break;
    }

    case 2: {
      // Golden Key (Babylon CreateTorus lies in XZ; rotate X = 90 deg to match)
      const bow = attach(
        `${prefix}_bow`,
        PrimitiveMesh.createTorus(engine, 0.5 / 2, 0.14 / 2, 12, 20)
      );
      bow.transform.position.y = 0.28;
      bow.transform.rotation.x = 90;

      const shaft = attach(
        `${prefix}_shaft`,
        PrimitiveMesh.createCylinder(engine, 0.12 / 2, 0.12 / 2, 0.7, 12)
      );
      shaft.transform.position.y = -0.18;

      const tooth1 = attach(
        `${prefix}_t1`,
        PrimitiveMesh.createCuboid(engine, 0.22, 0.1, 0.1)
      );
      tooth1.transform.setPosition(0.12, -0.42, 0);

      const tooth2 = attach(
        `${prefix}_t2`,
        PrimitiveMesh.createCuboid(engine, 0.18, 0.1, 0.1)
      );
      tooth2.transform.setPosition(0.1, -0.26, 0);
      break;
    }

    case 3: {
      // Shooting Star
      const core = attach(
        `${prefix}_starA`,
        createPolyhedronMesh(engine, 0.52, 'octahedron')
      );
      core.transform.rotation.z = 45;

      const cross = attach(
        `${prefix}_starB`,
        createPolyhedronMesh(engine, 0.52, 'octahedron'),
        accentMat
      );
      cross.transform.rotation.y = 45;
      break;
    }

    case 4: {
      // Lucky Penny
      const coin = attach(
        `${prefix}_coin`,
        PrimitiveMesh.createCylinder(engine, 1.05 / 2, 1.05 / 2, 0.16, 28)
      );
      coin.transform.rotation.x = 90;

      const rim = attach(
        `${prefix}_rim`,
        PrimitiveMesh.createTorus(engine, 0.85 / 2, 0.08 / 2, 12, 28),
        accentMat
      );
      rim.transform.position.z = 0.07;
      rim.transform.rotation.x = 90;
      break;
    }

    case 5: {
      // Horseshoe
      const arch = attach(
        `${prefix}_shoe`,
        PrimitiveMesh.createTorus(engine, 0.9 / 2, 0.22 / 2, 12, 24)
      );
      arch.transform.rotation.x = 90;
      arch.transform.scale.z = 1.15;

      const capL = attach(
        `${prefix}_capL`,
        PrimitiveMesh.createCuboid(engine, 0.24, 0.24, 0.24),
        accentMat
      );
      capL.transform.setPosition(-0.36, -0.36, 0);

      const capR = attach(
        `${prefix}_capR`,
        PrimitiveMesh.createCuboid(engine, 0.24, 0.24, 0.24),
        accentMat
      );
      capR.transform.setPosition(0.36, -0.36, 0);
      break;
    }

    case 6: {
      // Unicorn
      const crest = attach(
        `${prefix}_crest`,
        createPolyhedronMesh(engine, 0.46, 'icosahedron')
      );
      crest.transform.position.y = -0.14;

      const horn = attach(
        `${prefix}_horn`,
        PrimitiveMesh.createCylinder(engine, 0.03 / 2, 0.22 / 2, 0.62, 16),
        accentMat
      );
      horn.transform.setPosition(0.08, 0.34, 0);
      horn.transform.rotation.z = -0.25 * RAD2DEG;
      break;
    }

    case 7: {
      // Lucky Seven
      const topBar = attach(
        `${prefix}_top`,
        PrimitiveMesh.createCuboid(engine, 0.78, 0.22, 0.26)
      );
      topBar.transform.setPosition(0, 0.36, 0);

      const stem = attach(
        `${prefix}_stem`,
        PrimitiveMesh.createCuboid(engine, 0.24, 0.86, 0.26)
      );
      stem.transform.setPosition(0.06, -0.04, 0);
      stem.transform.rotation.z = -0.38 * RAD2DEG;

      const trim = attach(
        `${prefix}_trim`,
        PrimitiveMesh.createCuboid(engine, 0.84, 0.07, 0.3),
        accentMat
      );
      trim.transform.setPosition(0, 0.48, 0);
      break;
    }

    case 8: {
      // Pot of Gold
      const pot = attach(
        `${prefix}_pot`,
        PrimitiveMesh.createSphere(engine, 0.96 / 2, 20)
      );
      pot.transform.position.y = -0.12;
      pot.transform.scale.y = 0.85;

      // In Babylon lip had rotation.x = PI/2 (tilted from XZ into XY); Galacean torus is already in XY
      const lip = attach(
        `${prefix}_lip`,
        PrimitiveMesh.createTorus(engine, 0.74 / 2, 0.14 / 2, 12, 20)
      );
      lip.transform.position.y = 0.22;

      const gold = attach(
        `${prefix}_gold`,
        PrimitiveMesh.createSphere(engine, 0.66 / 2, 14),
        accentMat
      );
      gold.transform.position.y = 0.26;
      gold.transform.scale.y = 0.55;
      break;
    }

    case 9: {
      // Four-Leaf Clover (Wild)
      const offsets: [number, number][] = [
        [-0.24, 0.24],
        [0.24, 0.24],
        [-0.24, -0.24],
        [0.24, -0.24],
      ];
      offsets.forEach(([ox, oy], idx) => {
        const leaf = attach(
          `${prefix}_leaf_${idx}`,
          PrimitiveMesh.createSphere(engine, 0.48 / 2, 16)
        );
        leaf.transform.setPosition(ox, oy, 0);
        leaf.transform.scale.z = 0.45;
      });

      const center = attach(
        `${prefix}_center`,
        PrimitiveMesh.createSphere(engine, 0.24 / 2, 12),
        accentMat
      );
      center.transform.position.z = 0.08;
      break;
    }

    case 10: {
      // Golden Acorn (Scatter)
      const nut = attach(
        `${prefix}_nut`,
        PrimitiveMesh.createSphere(engine, 0.78 / 2, 18)
      );
      nut.transform.position.y = -0.12;
      nut.transform.setScale(0.88, 1.12, 0.88);

      const cap = attach(
        `${prefix}_cap`,
        createHemisphereMesh(engine, 0.88 / 2, 18),
        accentMat
      );
      cap.transform.position.y = 0.06;

      const stem = attach(
        `${prefix}_stem`,
        PrimitiveMesh.createCylinder(engine, 0.1 / 2, 0.1 / 2, 0.24, 10),
        accentMat
      );
      stem.transform.position.y = 0.5;
      break;
    }

    case 11: {
      // Mystery Charm Gift Box (Bonus)
      attach(`${prefix}_box`, PrimitiveMesh.createCuboid(engine, 0.82, 0.82, 0.82));

      attach(
        `${prefix}_ribX`,
        PrimitiveMesh.createCuboid(engine, 0.86, 0.86, 0.18),
        accentMat
      );
      attach(
        `${prefix}_ribZ`,
        PrimitiveMesh.createCuboid(engine, 0.18, 0.86, 0.86),
        accentMat
      );

      const bow = attach(
        `${prefix}_bow`,
        PrimitiveMesh.createTorus(engine, 0.42 / 2, 0.12 / 2, 12, 16),
        accentMat
      );
      bow.transform.position.y = 0.48;
      bow.transform.rotation.x = 90;
      break;
    }

    default: {
      // Generic faceted gem fallback for custom symbol IDs
      attach(
        `${prefix}_gem`,
        createPolyhedronMesh(engine, 0.56, 'icosahedron')
      );
      break;
    }
  }

  return entities;
}

export function createProceduralSymbol(
  name: string,
  initialSymbolId: SymbolId,
  specials: SpecialSymbolsConfig,
  position: Vector3,
  parent: Entity,
  engine: Engine
): GalaceanProceduralSymbolHandle {
  const root = parent.createChild(name);
  root.transform.position.copyFrom(position);

  const visualContainer = root.createChild(`${name}_Visual`);
  visualContainer.transform.setRotation(0.22 * RAD2DEG, 0.35 * RAD2DEG, 0);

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

  const mainMat = createMaterial(getStyle(currentSymbol), engine);
  const accentMat = createMaterial(
    { baseColor: '#fde047', emissiveColor: '#ca8a04', metallic: 0.85, roughness: 0.2 },
    engine
  );

  let entities = buildSymbolParts(name, currentSymbol, visualContainer, mainMat, accentMat, engine);

  const syncMaterialState = () => {
    const style = getStyle(currentSymbol);
    const alpha = dimmed ? 0.3 : 1.0;

    mainMat.baseColor = hexToColor(style.baseColor, alpha);
    mainMat.metallic = style.metallic;
    mainMat.roughness = style.roughness;

    const emissiveFactor = highlighted ? 1.15 : 0.35;
    mainMat.emissiveColor = hexToColor(
      highlighted ? '#ffffff' : style.emissiveColor,
      1
    ).scale(emissiveFactor);

    accentMat.baseColor = hexToColor('#fde047', alpha);
    accentMat.emissiveColor = hexToColor('#fde047', 1).scale(highlighted ? 1.1 : 0.4);

    if (!highlighted) {
      visualContainer.transform.setScale(1, 1, 1);
    }
  };

  syncMaterialState();

  return {
    root,
    setSymbol: (symbolId: SymbolId) => {
      if (symbolId === currentSymbol) return;
      entities.forEach((e) => e.destroy());
      currentSymbol = symbolId;
      entities = buildSymbolParts(name, currentSymbol, visualContainer, mainMat, accentMat, engine);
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
        visualContainer.transform.setScale(pulse, pulse, pulse);
        visualContainer.transform.rotation.y =
          (0.35 + Math.sin(elapsedSeconds * 4) * 0.25) * RAD2DEG;
      } else {
        visualContainer.transform.rotation.y = 0.35 * RAD2DEG;
      }
    },
    dispose: () => {
      entities.forEach((e) => e.destroy());
      mainMat.destroy();
      accentMat.destroy();
      visualContainer.destroy();
      root.destroy();
    },
  };
}
