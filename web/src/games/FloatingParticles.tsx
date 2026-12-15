/**
 * FloatingParticles — generic ambient particle layer for the slot game,
 * replacing the legacy PlayCanvas `standardButterfly` / `stoppingButterfly`
 * scripts (see archive/lucky-charms-playcanvas-script.js).
 *
 * Naming: "butterflies" was theme-specific jargon; this layer is now simply
 * configurable Floating Particles driven entirely by data
 * (`FloatingParticlesConfig` from @project/slot-core — pure types/config,
 * no client-library references in the core lib).
 *
 * Behaviour ported from the legacy scripts:
 *  - a small flock drifts around the symbol grid on sine paths
 *    (StandardButterfly.update: x/y wander + facing flips),
 *  - each particle respawns after a random lifetime
 *    (refresh_timer = round(random(15..30)) frames @60fps → seconds),
 *  - spawn positions jitter inside the reel area (y = random(-2.5..2.5),
 *    z ∈ {0, 4} layers) — here expressed as bounds in the config.
 *
 * GSAP is wired in here (client-side only) to animate respawn fade-ins —
 * the direct analogue of `pc.Application.tween` in the original code.
 * Set `floatingParticles.enabled = false` in a theme pack (or pass
 * `enabled={false}`) to remove the layer entirely.
 */
import {
  Color3,
  Mesh,
  MeshBuilder,
  Scene,
  StandardMaterial,
  TransformNode,
} from '@babylonjs/core';
import gsap from 'gsap';
import type { FloatingParticlesConfig } from '@project/slot-core';

interface ParticleState {
  /** Per-particle phase offset so the flock doesn't move in lockstep. */
  seed: number;
  /** Seconds alive so far; respawn at lifetime. */
  age: number;
  lifetime: number;
  colorIndex: number;
}

export interface FloatingParticlesProps {
  config?: FloatingParticlesConfig;
  /** Master override — lets a presentation hide particles without editing the theme. */
  enabled?: boolean;
}

export interface FloatingParticlesController {
  dispose: () => void;
}

function pickLifetime(cfg: FloatingParticlesConfig): number {
  return (
    cfg.lifetimeSeconds.min +
    Math.random() * Math.max(0, cfg.lifetimeSeconds.max - cfg.lifetimeSeconds.min)
  );
}

export function createFloatingParticles(
  scene: Scene,
  { config, enabled }: FloatingParticlesProps
): FloatingParticlesController {
  const count = config && (enabled ?? config.enabled) ? Math.max(0, config.count) : 0;

  if (count === 0 || !config) {
    return { dispose: () => undefined };
  }

  const root = new TransformNode('FloatingParticlesGroup', scene);
  const colors = config.colors.length > 0 ? config.colors : ['#c4b5fd', '#a78bfa'];

  // Per-particle randomness mirrors the legacy pc.math.random spawns.
  const states: ParticleState[] = Array.from({ length: count }, (_, i) => ({
    seed: i * 1.37 + Math.random() * 0.5,
    age: Math.random() * 0.8, // stagger initial respawns
    lifetime: pickLifetime(config),
    colorIndex: i % Math.max(1, colors.length),
  }));

  const groups: TransformNode[] = [];
  const leftMats: StandardMaterial[] = [];
  const rightMats: StandardMaterial[] = [];
  const meshes: Mesh[] = [];

  for (let i = 0; i < count; i++) {
    const group = new TransformNode(`Particle_${i}`, scene);
    group.parent = root;
    groups.push(group);

    const c0 = colors[(states[i].colorIndex ?? 0) % colors.length];
    const c1 = colors[((states[i].colorIndex ?? 0) + 1) % colors.length];

    // Left wing (carries the material we fade on respawn)
    const leftMat = new StandardMaterial(`ParticleWingLMat_${i}`, scene);
    leftMat.emissiveColor = Color3.FromHexString(c0);
    leftMat.disableLighting = true;
    leftMat.backFaceCulling = false;
    leftMat.alpha = 0.85;
    leftMats.push(leftMat);

    const leftWing = MeshBuilder.CreatePlane(
      `ParticleWingL_${i}`,
      { width: 0.18, height: 0.3 },
      scene
    );
    leftWing.rotation.z = 0.6;
    leftWing.material = leftMat;
    leftWing.parent = group;
    meshes.push(leftWing);

    // Right wing
    const rightMat = new StandardMaterial(`ParticleWingRMat_${i}`, scene);
    rightMat.emissiveColor = Color3.FromHexString(c1);
    rightMat.disableLighting = true;
    rightMat.backFaceCulling = false;
    rightMat.alpha = 0.85;
    rightMats.push(rightMat);

    const rightWing = MeshBuilder.CreatePlane(
      `ParticleWingR_${i}`,
      { width: 0.18, height: 0.3 },
      scene
    );
    rightWing.rotation.z = -0.6;
    rightWing.material = rightMat;
    rightWing.parent = group;
    meshes.push(rightWing);
  }

  let elapsedSeconds = 0;
  const engine = scene.getEngine();

  const renderObserver = scene.onBeforeRenderObservable.add(() => {
    const dt = engine.getDeltaTime() / 1000;
    elapsedSeconds += dt;
    const t = elapsedSeconds;

    for (let i = 0; i < count; i++) {
      const g = groups[i];
      const s = states[i];
      if (!g || !s) continue;

      // Respawn when the lifetime expires (legacy refresh_timer behaviour):
      // re-randomise age/lifetime/color and GSAP-tween the fade-in.
      s.age += dt;
      if (s.age >= s.lifetime) {
        s.age = 0;
        s.lifetime = pickLifetime(config);
        s.colorIndex = Math.floor(Math.random() * Math.max(1, colors.length));

        const lMat = leftMats[i];
        const rMat = rightMats[i];
        if (lMat) {
          lMat.emissiveColor = Color3.FromHexString(colors[s.colorIndex % colors.length]);
          // GSAP replaces pc.Application.tween — quick opacity fade-in on respawn.
          gsap.fromTo(lMat, { alpha: 0 }, { alpha: 0.85, duration: 0.4, ease: 'power1.out' });
        }
        if (rMat) {
          rMat.emissiveColor = Color3.FromHexString(colors[(s.colorIndex + 1) % colors.length]);
        }
      }

      // Sine-path wander (port of StandardButterfly flight curve).
      g.position.x = Math.sin(t * config.speed + s.seed * 2.1) * config.bounds.x;
      g.position.y =
        Math.sin(t * config.speed * 2.2 + s.seed) * config.wobbleAmplitude +
        Math.cos(t * 0.3 + s.seed) * config.bounds.y * 0.4;
      g.position.z = Math.cos(t * config.speed * 0.75 + s.seed * 1.7) * config.bounds.z - 1;

      // Facing flip (legacy `facing: left/right`) via yaw mirror.
      g.rotation.y = Math.cos(t * config.speed + s.seed * 2.1) > 0 ? 0.4 : -0.4;

      // Wing flap: squeeze the group's x-scale like the 0.7x-speed flipbook.
      g.scaling.x = 0.55 + Math.abs(Math.sin(t * 4.2 + s.seed * 3)) * 0.45;
    }
  });

  return {
    dispose: () => {
      scene.onBeforeRenderObservable.remove(renderObserver);
      leftMats.forEach((m) => {
        gsap.killTweensOf(m);
        m.dispose();
      });
      rightMats.forEach((m) => {
        gsap.killTweensOf(m);
        m.dispose();
      });
      meshes.forEach((mesh) => mesh.dispose());
      groups.forEach((grp) => grp.dispose());
      root.dispose();
    },
  };
}
