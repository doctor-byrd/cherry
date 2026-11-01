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
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group, Mesh, MeshBasicMaterial } from 'three';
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

function pickLifetime(cfg: FloatingParticlesConfig): number {
  return (
    cfg.lifetimeSeconds.min +
    Math.random() * Math.max(0, cfg.lifetimeSeconds.max - cfg.lifetimeSeconds.min)
  );
}

export function FloatingParticles({ config, enabled }: FloatingParticlesProps) {
  const groups = useRef<(Group | null)[]>([]);
  // Left-wing meshes carry the material we fade on respawn.
  const wingMats = useRef<(MeshBasicMaterial | null)[]>([]);

  const count = config && (enabled ?? config.enabled) ? Math.max(0, config.count) : 0;

  // Per-particle randomness mirrors the legacy pc.math.random spawns.
  const states = useMemo<ParticleState[]>(
    () =>
      Array.from({ length: count }, (_, i) => ({
        seed: i * 1.37 + Math.random() * 0.5,
        age: Math.random() * 0.8, // stagger initial respawns
        lifetime: config ? pickLifetime(config) : 1,
        colorIndex: i % Math.max(1, config?.colors.length ?? 1),
      })),
    [count, config]
  );

  useFrame(({ clock }, dt) => {
    if (!config || count === 0) return;
    const t = clock.getElapsedTime();
    for (let i = 0; i < count; i++) {
      const g = groups.current[i];
      const s = states[i];
      if (!g || !s) continue;

      // Respawn when the lifetime expires (legacy refresh_timer behaviour):
      // re-randomise age/lifetime/color and GSAP-tween the fade-in.
      s.age += dt;
      if (s.age >= s.lifetime) {
        s.age = 0;
        s.lifetime = pickLifetime(config);
        s.colorIndex = Math.floor(Math.random() * Math.max(1, config.colors.length));
        const mat = wingMats.current[i];
        if (mat) {
          // GSAP replaces pc.Application.tween — quick opacity fade-in on respawn.
          gsap.fromTo(mat, { opacity: 0 }, { opacity: 0.85, duration: 0.4, ease: 'power1.out' });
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
      g.scale.x = 0.55 + Math.abs(Math.sin(t * 4.2 + s.seed * 3)) * 0.45;
    }
  });

  if (count === 0 || !config) return null;

  const colors = config.colors.length > 0 ? config.colors : ['#c4b5fd', '#a78bfa'];

  return (
    <>
      {Array.from({ length: count }, (_, i) => {
        const c0 = colors[(states[i]?.colorIndex ?? 0) % colors.length];
        const c1 = colors[((states[i]?.colorIndex ?? 0) + 1) % colors.length];
        return (
          <group
            key={i}
            ref={(el) => {
              groups.current[i] = el;
            }}
          >
            {/* Two mirrored quads read as a flapping particle (legacy butterfly sprite). */}
            <mesh
              rotation={[0, 0, 0.6]}
              ref={(el: Mesh | null) => {
                wingMats.current[i] = (el?.material as MeshBasicMaterial) ?? null;
              }}
            >
              <planeGeometry args={[0.18, 0.3]} />
              <meshBasicMaterial color={c0} transparent opacity={0.85} side={2} />
            </mesh>
            <mesh rotation={[0, 0, -0.6]}>
              <planeGeometry args={[0.18, 0.3]} />
              <meshBasicMaterial color={c1} transparent opacity={0.85} side={2} />
            </mesh>
          </group>
        );
      })}
    </>
  );
}

export default FloatingParticles;
