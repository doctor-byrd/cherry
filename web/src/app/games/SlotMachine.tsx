/**
 * SlotMachine — R3F/Three.js presentation shell for the engine-free
 * `@project/slot-core` library. This is the migration target for
 * archive/lucky-charms-playcanvas-script.js: every PlayCanvas subsystem
 * finds a direct analogue here (see GAME-MIGRATION-PLAN.md §B).
 *
 *   PlayCanvas                          ->  This component
 *   app.root.findByName("ReelN")        ->  <group> per reel, keyed by index
 *   slotMachineLogic.update physics     ->  useFrame + reel scroll offsets
 *   sprite immediate-mode HUD           ->  DOM overlay (hit-testing free)
 *   fontRenderer bitmap text            ->  styled DOM numbers (no network fonts)
 *   drawPayLine timer highlight         ->  'payline.highlight' engine event
 *   pc.math.random                      ->  injectable Rng (seeded in stories/tests)
 *
 * The component is fully driven by props: pass any `SlotGameConfig` theme
 * pack (luckyCharms, classicThreeReeler, …) and it renders that game.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import {
  SlotEngine,
  seededRng,
  type EngineState,
  type SlotGameConfig,
  type SpinResult,
} from '@project/slot-core';
import { SymbolMesh, type SymbolVisual } from './MeshSymbols';

// Legacy grid geometry constants (slotMachineLogic symbol placement):
// x = -3.2..3.2 step 1.6; visible rows y = 4.6 / 3.0 / 1.4. Re-based so the
// grid centre sits at the origin for a symmetric camera framing.
const REEL_SPACING_X = 1.6;
const ROW_SPACING_Y = 1.6;

function reelX(reel: number, reels: number): number {
  return (reel - (reels - 1) / 2) * REEL_SPACING_X;
}
function rowY(row: number, rows: number): number {
  return ((rows - 1) / 2 - row) * ROW_SPACING_Y;
}

/** Per-reel vertical scroll offset while spinning (legacy velocity model). */
interface ReelMotion {
  offset: number; // current scroll in symbol units
  velocity: number; // symbols per second
  stopped: boolean;
}

interface ReelProps {
  index: number;
  config: SlotGameConfig;
  motionRef: React.MutableRefObject<ReelMotion[]>;
  result: SpinResult | null;
  spinning: boolean;
  /** Rows of the currently-highlighted payline on this reel (-1 = none). */
  highlightedRow: number;
  dimNonWinning: boolean;
  overrides?: Record<number, SymbolVisual>;
}

/**
 * One reel column. During spins the whole group scrolls upward with
 * wrap-around (the Three.js port of `updateSymbolPositions`), recycling the
 * same meshes like the legacy buildSymbols/removeSymbols pool did.
 */
function Reel({
  index,
  config,
  motionRef,
  result,
  spinning,
  highlightedRow,
  dimNonWinning,
  overrides,
}: ReelProps) {
  const group = useRef<Group>(null);
  const { reels, rows } = config.grid;
  const strip = config.reelStrips[index];

  useFrame((_, dt) => {
    const m = motionRef.current[index];
    if (!m || !group.current) return;
    if (!m.stopped) {
      // Wind-up ramp handled via velocity set by the engine listener below.
      m.offset += m.velocity * Math.min(dt, 0.05);
      // Wrap one full cell so textures/meshes recycle seamlessly.
      if (m.offset >= ROW_SPACING_Y) m.offset -= ROW_SPACING_Y;
      group.current.position.y = m.offset;
    } else if (m.offset !== 0) {
      // Settle back to the exact grid alignment (legacy stop snap).
      m.offset = Math.max(0, m.offset - dt * 8 * ROW_SPACING_Y);
      group.current.position.y = m.offset;
    }
  });

  const grid = result?.grid;
  const cells: React.ReactNode[] = [];
  for (let r = 0; r < rows; r++) {
    // While spinning show pseudo-random filler from the strip; when stopped
    // show the evaluated grid window.
    const symbol =
      spinning || !grid ? strip[(r * 7 + index * 3) % strip.length] : grid[index][r];
    const dim = dimNonWinning && highlightedRow < 0;
    cells.push(
      <SymbolMesh
        key={r}
        symbol={symbol}
        position={[reelX(index, reels), rowY(r, rows), 0]}
        specials={config.specialSymbols}
        overrides={overrides}
        highlight={highlightedRow === r}
        dim={dim}
      />
    );
  }

  return (
    <group ref={group}>
      {cells}
      {/* reel frame bar behind the symbols */}
      <mesh position={[reelX(index, reels), 0, -0.6]}>
        <boxGeometry args={[REEL_SPACING_X * 0.92, rows * ROW_SPACING_Y + 0.4, 0.3]} />
        <meshStandardMaterial color="#1e293b" roughness={0.7} metalness={0.15} />
      </mesh>
    </group>
  );
}

/**
 * Glowing polyline across the winning payline cells — replaces the legacy
 * `drawPayLine` immediate-mode rendering. Built from plain three Line primitives.
 */
function PaylineLine({ config, rows }: { config: SlotGameConfig; rows: number[] }) {
  const points = useMemo(() => {
    const pts: [number, number, number][] = [];
    rows.forEach((row, reel) => {
      if (row < 0) return;
      pts.push([reelX(reel, config.grid.reels), rowY(row, config.grid.rows), 0.9]);
    });
    return pts;
  }, [rows, config]);

  if (points.length < 2) return null;
  const segments: React.ReactNode[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[i + 1];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    segments.push(
      <mesh key={i} position={[(x1 + x2) / 2, (y1 + y2) / 2, 0.9]} rotation={[0, 0, Math.atan2(dy, dx)]}>
        <planeGeometry args={[len, 0.08]} />
        <meshBasicMaterial color="#fbbf24" transparent opacity={0.9} toneMapped={false} />
      </mesh>
    );
  }
  return <group>{segments}</group>;
}

/** Ambient butterflies — procedural sine-path stand-in for the legacy sprites. */
function Butterflies({ count = 4 }: { count?: number }) {
  const refs = useRef<(Group | null)[]>([]);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    refs.current.forEach((g, i) => {
      if (!g) return;
      g.position.x = Math.sin(t * 0.4 + i * 2.1) * 4.6;
      g.position.y = 2.6 + Math.sin(t * 0.9 + i) * 0.8;
      g.position.z = Math.cos(t * 0.3 + i * 1.7) * 1.5 - 1;
    });
  });
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <group
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
        >
          <mesh rotation={[0, 0, 0.6]}>
            <planeGeometry args={[0.18, 0.3]} />
            <meshBasicMaterial color="#c4b5fd" transparent opacity={0.8} side={2} />
          </mesh>
          <mesh rotation={[0, 0, -0.6]}>
            <planeGeometry args={[0.18, 0.3]} />
            <meshBasicMaterial color="#a78bfa" transparent opacity={0.8} side={2} />
          </mesh>
        </group>
      ))}
    </>
  );
}

export interface SlotMachineProps {
  config: SlotGameConfig;
  /** Inject a seeded RNG for deterministic demos/tests. */
  seed?: number;
  /** Auto-run a spin shortly after mount (used by the story). */
  autoStart?: boolean;
  visualOverrides?: Record<number, SymbolVisual>;
}

const STATE_LABEL: Record<EngineState, string> = {
  IDLE: 'Ready',
  WIND_UP: 'Spinning…',
  SPINNING: 'Spinning…',
  REEL_STOP: 'Stopping…',
  SETTLE: 'Stopping…',
  PAYLINE_ANIM: 'Winning!',
  WIN_PRESENTATION: 'Winning!',
  FREE_SPINS_AWARD: 'Free spins!',
  BONUS_GAME: 'Bonus game!',
  COOLDOWN: 'Free spins…',
};

export function SlotMachine({ config, seed, autoStart, visualOverrides }: SlotMachineProps) {
  const engine = useMemo(
    () => new SlotEngine({ config, rng: seed !== undefined ? seededRng(seed) : undefined }),
    [config, seed]
  );

  const motionRef = useRef<ReelMotion[]>(
    Array.from({ length: config.grid.reels }, () => ({
      offset: 0,
      velocity: 0,
      stopped: true,
    }))
  );

  const [state, setState] = useState<EngineState>('IDLE');
  const [result, setResult] = useState<SpinResult | null>(null);
  const [balance, setBalance] = useState(engine.balance.balance);
  const [winDisplay, setWinDisplay] = useState(0);
  const [betIndexLabel, setBetLabel] = useState(
    `${config.bets[config.defaultBetIndex]} / line`
  );
  const [freeSpins, setFreeSpins] = useState(0);
  const [highlight, setHighlight] = useState<{ payline: number; rowByReel: number[] } | null>(
    null
  );
  const [bonusPrompt, setBonusPrompt] = useState(false);

  // ---- engine <-> react wiring -------------------------------------------
  useEffect(() => {
    const offs: (() => void)[] = [];
    offs.push(
      engine.on('state.changed', (_from, to) => {
        setState(to);
        const spinningNow = to === 'WIND_UP' || to === 'SPINNING' || to === 'REEL_STOP';
        motionRef.current.forEach((m) => {
          m.stopped = !spinningNow;
          m.velocity = spinningNow ? 14 : 0; // symbols/sec (legacy max ~0.5/frame @60fps ≈ 30, damped for readability)
        });
        if (to === 'IDLE') setHighlight(null);
      })
    );
    offs.push(engine.on('result.received', (r) => setResult(r)));
    offs.push(
      engine.on('reel.stopped', (reel) => {
        const m = motionRef.current[reel];
        if (m) {
          m.stopped = true;
          m.velocity = 0;
        }
      })
    );
    offs.push(engine.on('balance.changed', (b) => setBalance(b)));
    offs.push(
      engine.on('bet.changed', (lineBet, totalBet) =>
        setBetLabel(`${lineBet} / line · ${totalBet} total`)
      )
    );
    offs.push(
      engine.on('payline.highlight', (idx) => {
        const wins = engine.lastResult?.lineWins ?? [];
        const w = wins[idx];
        if (!w) return;
        const rowByReel: number[] = new Array<number>(config.grid.reels).fill(-1);
        w.rows.forEach((row, reel) => {
          rowByReel[reel] = row;
        });
        setHighlight({ payline: w.payline, rowByReel });
      })
    );
    offs.push(engine.on('feature.freeSpinsAwarded', (n) => setFreeSpins(n)));
    offs.push(engine.on('feature.bonusGameStarted', () => setBonusPrompt(true)));
    return () => offs.forEach((off) => off());
  }, [engine, config]);

  // Drive the FSM + numeric roll-ups from the render loop.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      engine.tick(dt);
      setWinDisplay(Math.round(engine.win.displayedWin));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [engine]);

  useEffect(() => {
    setBetLabel(`${engine.bet.lineBet} / line · ${engine.bet.totalBet} total`);
  }, [engine]);

  useEffect(() => {
    if (autoStart) {
      const t = setTimeout(() => engine.spin(), 400);
      return () => clearTimeout(t);
    }
  }, [engine, autoStart]);

  const spinning = state === 'WIND_UP' || state === 'SPINNING' || state === 'REEL_STOP';
  const showDim = highlight !== null;

  const pickBonus = () => {
    const range = config.features.bonusGame?.prizeMultiplierRange ?? { min: 1, max: 5 };
    const mult = range.min + Math.random() * (range.max - range.min);
    engine.completeBonusGame(mult);
    setBonusPrompt(false);
  };

  return (
    <div style={{ position: 'relative', width: '100%', height: '100vh', background: 'linear-gradient(#150a2e, #2d1b4e)' }}>
      <Canvas camera={{ position: [0, 0.2, 9.5], fov: 45 }} dpr={[1, 2]}>
        <ambientLight intensity={0.45} />
        <directionalLight position={[5, 8, 5]} intensity={1.3} />
        <directionalLight position={[-5, 3, -4]} intensity={0.5} color="#8ab4ff" />
        <pointLight position={[0, 0, 4]} intensity={30} color="#ffd27a" distance={18} decay={2} />

        <group position={[0, 0.2, 0]}>
          {Array.from({ length: config.grid.reels }, (_, i) => (
            <Reel
              key={`${config.name}-${i}`}
              index={i}
              config={config}
              motionRef={motionRef}
              result={result}
              spinning={spinning}
              highlightedRow={highlight ? highlight.rowByReel[i] : -1}
              dimNonWinning={showDim}
              overrides={visualOverrides}
            />
          ))}

          {/* Winning payline polyline — replaces the legacy drawPayLine
              immediate-mode line rendering on the HUD render target. */}
          {highlight && result && !spinning && (
            <PaylineLine config={config} rows={highlight.rowByReel} />
          )}

          {/* backdrop panel */}
          <mesh position={[0, 0, -1]}>
            <planeGeometry args={[config.grid.reels * REEL_SPACING_X + 1.6, config.grid.rows * ROW_SPACING_Y + 1.4]} />
            <meshStandardMaterial color="#0f172a" roughness={0.9} metalness={0.05} />
          </mesh>
        </group>
        <Butterflies />
      </Canvas>

      {/* ---- DOM HUD (replaces the legacy immediate-mode sprite HUD) ---- */}
      <div style={hudPanel}>
        <span><b>{config.name}</b></span>
        <span>{STATE_LABEL[state]}</span>
        {freeSpins > 0 && <span style={{ color: '#fbbf24' }}>FREE ×{freeSpins}</span>}
      </div>
      <div style={balancePanel}>
        <label>Balance</label>
        <strong>{Math.round(balance)}</strong>
      </div>
      {winDisplay > 0 && (
        <div style={winBanner}>
          <label>Win</label>
          <strong>{winDisplay}</strong>
          <em>{engine.win.tier}</em>
        </div>
      )}
      <div style={controlsBar}>
        <button style={btn} onClick={() => engine.changeBet(-1)} disabled={spinning}>−</button>
        <span style={{ minWidth: 120, textAlign: 'center' }}>{betIndexLabel}</span>
        <button style={btn} onClick={() => engine.changeBet(1)} disabled={spinning}>+</button>
        <button style={{ ...btn, background: '#7c3aed' }} onClick={() => engine.spin()} disabled={spinning}>
          SPIN
        </button>
        <button style={btn} onClick={() => engine.startAutoSpin(10)} disabled={spinning}>AUTO ×10</button>
      </div>

      {bonusPrompt && (
        <div style={modalScrim}>
          <div style={modalCard}>
            <h3>Bonus Game</h3>
            <p>Pick a lucky box!</p>
            <div style={{ display: 'flex', gap: 12 }}>
              {Array.from({ length: config.features.bonusGame?.pickCount ?? 3 }, (_, i) => (
                <button key={i} style={{ ...btn, fontSize: 28, padding: 18 }} onClick={pickBonus}>
                  🎁
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---- tiny inline style sheet (keeps the story asset/CSS-free) -------------
const hudPanel: React.CSSProperties = {
  position: 'absolute', top: 12, left: 12, display: 'flex', gap: 16, alignItems: 'center',
  padding: '8px 14px', borderRadius: 10, background: 'rgba(15,23,42,0.7)', color: '#e2e8f0',
  fontFamily: 'system-ui, sans-serif', fontSize: 14,
};
const balancePanel: React.CSSProperties = {
  position: 'absolute', top: 12, right: 12, display: 'flex', flexDirection: 'column',
  alignItems: 'flex-end', padding: '8px 14px', borderRadius: 10,
  background: 'rgba(15,23,42,0.7)', color: '#e2e8f0', fontFamily: 'system-ui, sans-serif',
};
const winBanner: React.CSSProperties = {
  position: 'absolute', top: '18%', left: '50%', transform: 'translateX(-50%)',
  display: 'flex', gap: 10, alignItems: 'baseline', padding: '10px 22px', borderRadius: 999,
  background: 'rgba(124,58,237,0.85)', color: 'white', fontFamily: 'system-ui, sans-serif',
};
const controlsBar: React.CSSProperties = {
  position: 'absolute', bottom: 16, left: '50%', transform: 'translateX(-50%)',
  display: 'flex', gap: 10, alignItems: 'center', padding: 10, borderRadius: 14,
  background: 'rgba(15,23,42,0.75)', color: '#e2e8f0', fontFamily: 'system-ui, sans-serif',
};
const btn: React.CSSProperties = {
  padding: '10px 18px', borderRadius: 10, border: 'none', cursor: 'pointer',
  background: '#334155', color: 'white', fontWeight: 700,
};
const modalScrim: React.CSSProperties = {
  position: 'absolute', inset: 0, display: 'grid', placeItems: 'center',
  background: 'rgba(2,6,23,0.6)',
};
const modalCard: React.CSSProperties = {
  padding: 24, borderRadius: 16, background: '#1e293b', color: '#e2e8f0',
  fontFamily: 'system-ui, sans-serif', textAlign: 'center',
};

export default SlotMachine;
