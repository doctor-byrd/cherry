/**
 * SlotMachine — Babylon.js presentation shell for the engine-free
 * `@project/slot-core` library. This is the migration target for
 * archive/lucky-charms-playcanvas-script.js: every PlayCanvas subsystem
 * finds a direct analogue here (see GAME-MIGRATION-PLAN.md §B).
 *
 *   PlayCanvas                          ->  This component
 *   app.root.findByName("ReelN")        ->  TransformNode per reel, keyed by index
 *   slotMachineLogic.update physics     ->  onBeforeRenderObservable + reel scroll offsets
 *   sprite immediate-mode HUD           ->  DOM overlay (hit-testing free)
 *   fontRenderer bitmap text            ->  styled DOM numbers (no network fonts)
 *   drawPayLine timer highlight         ->  'payline.highlight' engine event
 *   pc.math.random                      ->  injectable Rng (seeded in stories/tests)
 *
 * The component is fully driven by props: pass any `SlotGameConfig` theme
 * pack (luckyCharms, classicThreeReeler, …) and it renders that game.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Color3,
  Color4,
  DirectionalLight,
  Engine,
  FreeCamera,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  PointLight,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import gsap from 'gsap';
import {
  SlotEngine,
  seededRng,
  type EngineState,
  type SlotGameConfig,
  type SpinResult,
} from '@project/slot-core';
import {
  createSymbolMesh,
  type SymbolMeshController,
  type SymbolVisual,
} from './MeshSymbols';
import {
  createFloatingParticles,
  type FloatingParticlesController,
} from './FloatingParticles';
import { getSlotAudio, type SlotAudioManager, type SlotSoundName } from './audio';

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

/**
 * Per-reel vertical scroll state — a frame-exact port of the legacy
 * `SlotMachineLogic` velocity model (PlayCanvas @60fps):
 *
 *   WIND UP : v += incrementUpPerFrame   until +maxSpeed (capped at 10 frames)
 *   SPINNING: v -= incrementDownPerFrame every frame, crossing zero into a
 *             reverse drift capped at -maxSpeed (the classic "reels settle
 *             backwards" feel of the original game)
 *
 * Offsets are tracked in world units; velocities converted to units/sec by
 * multiplying the per-frame value by 60 so playback is framerate-independent.
 */
interface ReelMotion {
  offset: number; // current scroll in world units
  /** Legacy `reel_velocity` in world units per FRAME (signed). */
  velocityPerFrame: number;
  stopped: boolean;
  /** True once the engine reported this reel stopped -> snap-back easing. */
  settling: boolean;
}

interface ReelNodeHandle {
  root: TransformNode;
  frameMesh: Mesh;
  cells: SymbolMeshController[];
  dispose: () => void;
}

/**
 * Builds one reel column in Babylon.js. During spins the whole TransformNode
 * scrolls upward with wrap-around (the Babylon.js port of `updateSymbolPositions`),
 * recycling the same meshes like the legacy buildSymbols/removeSymbols pool did.
 */
function createReelNode(
  index: number,
  scene: Scene,
  parent: TransformNode,
  config: SlotGameConfig,
  overrides?: Record<number, SymbolVisual>
): ReelNodeHandle {
  const { reels, rows } = config.grid;
  const strip = config.reelStrips[index];
  const xPos = reelX(index, reels);

  const root = new TransformNode(`Reel${index}`, scene);
  root.parent = parent;

  // Reel frame bar behind the symbols
  const frameMesh = MeshBuilder.CreateBox(
    `ReelFrame${index}`,
    {
      width: REEL_SPACING_X * 0.92,
      height: rows * ROW_SPACING_Y + 0.4,
      depth: 0.3,
    },
    scene
  );
  frameMesh.position.set(xPos, 0, -0.6);
  frameMesh.parent = root;

  const frameMat = new StandardMaterial(`ReelFrameMat${index}`, scene);
  frameMat.diffuseColor = Color3.FromHexString('#1e293b');
  frameMat.specularColor = new Color3(0.15, 0.15, 0.15);
  frameMat.roughness = 0.7;
  frameMesh.material = frameMat;

  // Symbol cells
  const cells: SymbolMeshController[] = [];
  for (let r = 0; r < rows; r++) {
    const initialSymbol = strip[(r * 7 + index * 3) % strip.length];
    const cell = createSymbolMesh(scene, {
      name: `Reel${index}_Row${r}`,
      parent: root,
      symbol: initialSymbol,
      position: new Vector3(xPos, rowY(r, rows), 0),
      specials: config.specialSymbols,
      overrides,
      highlight: false,
      dim: false,
    });
    cells.push(cell);
  }

  return {
    root,
    frameMesh,
    cells,
    dispose: () => {
      cells.forEach((c) => c.dispose());
      frameMat.dispose();
      frameMesh.dispose();
      root.dispose();
    },
  };
}

/**
 * Glowing polyline across the winning payline cells — replaces the legacy
 * `drawPayLine` immediate-mode rendering. Built from unlit Babylon.js planes.
 */
function buildPaylineMeshes(
  scene: Scene,
  parent: TransformNode,
  config: SlotGameConfig,
  rows: number[]
): { dispose: () => void } {
  const pts: [number, number, number][] = [];
  rows.forEach((row, reel) => {
    if (row < 0) return;
    pts.push([reelX(reel, config.grid.reels), rowY(row, config.grid.rows), 0.9]);
  });

  if (pts.length < 2) {
    return { dispose: () => undefined };
  }

  const root = new TransformNode('PaylineGroup', scene);
  root.parent = parent;

  const mat = new StandardMaterial('PaylineMat', scene);
  mat.emissiveColor = Color3.FromHexString('#fbbf24');
  mat.disableLighting = true;
  mat.alpha = 0.9;

  const meshes: Mesh[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);

    const seg = MeshBuilder.CreatePlane(`PaylineSeg_${i}`, { width: len, height: 0.08 }, scene);
    seg.position.set((x1 + x2) / 2, (y1 + y2) / 2, 0.9);
    seg.rotation.z = Math.atan2(dy, dx);
    seg.material = mat;
    seg.parent = root;
    meshes.push(seg);
  }

  return {
    dispose: () => {
      meshes.forEach((m) => m.dispose());
      mat.dispose();
      root.dispose();
    },
  };
}
export interface SlotMachineProps {
  config: SlotGameConfig;
  /** Inject a seeded RNG for deterministic demos/tests. */
  seed?: number;
  /** Auto-run a spin shortly after mount (used by the story). */
  autoStart?: boolean;
  visualOverrides?: Record<number, SymbolVisual>;
  /**
   * Audio manager (Howler-backed by default via getSlotAudio()). Pass
   * `silentAudio` to mute, or register tracks with registerAudioTracks()
   * once at bootstrap — the game runs asset-free until files exist.
   */
  audio?: SlotAudioManager;
  /** Override the theme's floating-particle on/off switch without editing it. */
  particlesEnabled?: boolean;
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

export function SlotMachine({
  config,
  seed,
  autoStart,
  visualOverrides,
  audio,
  particlesEnabled,
}: SlotMachineProps) {
  const engine = useMemo(
    () => new SlotEngine({ config, rng: seed !== undefined ? seededRng(seed) : undefined }),
    [config, seed]
  );
  const sound = audio ?? getSlotAudio();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<Scene | null>(null);
  const cabinetGroupRef = useRef<TransformNode | null>(null);
  const reelNodesRef = useRef<ReelNodeHandle[]>([]);
  const paylineHandleRef = useRef<{ dispose: () => void } | null>(null);
  const particlesHandleRef = useRef<FloatingParticlesController | null>(null);

  const motionRef = useRef<ReelMotion[]>(
    Array.from({ length: config.grid.reels }, () => ({
      offset: 0,
      velocityPerFrame: 0,
      stopped: true,
      settling: false,
    }))
  );
  const spinClockRef = useRef(0);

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

  // ---- Babylon.js Engine & Scene lifecycle -------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Transparent canvas so the CSS gradient background shows through (matching R3F <Canvas>)
    const babylonEngine = new Engine(
      canvas,
      true,
      { alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true },
      true
    );
    // Match R3F dpr={[1, 2]}
    babylonEngine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 2));

    const scene = new Scene(babylonEngine);
    scene.useRightHandedSystem = true;
    scene.clearColor = new Color4(0, 0, 0, 0);
    sceneRef.current = scene;

    // Camera matching R3F camera={{ position: [0, 0.2, 9.5], fov: 45 }}
    const camera = new FreeCamera('MainCamera', new Vector3(0, 0.2, 9.5), scene);
    camera.fov = (45 * Math.PI) / 180;
    camera.setTarget(new Vector3(0, 0.2, 0));

    // Lighting rig matching R3F lights
    const ambient = new HemisphericLight('AmbientLight', new Vector3(0, 1, 0), scene);
    ambient.intensity = 0.45;
    ambient.groundColor = new Color3(0.45, 0.45, 0.45);

    const keyLight = new DirectionalLight('KeyLight', new Vector3(-5, -8, -5).normalize(), scene);
    keyLight.position = new Vector3(5, 8, 5);
    keyLight.intensity = 1.3;

    const rimLight = new DirectionalLight('RimLight', new Vector3(5, -3, 4).normalize(), scene);
    rimLight.position = new Vector3(-5, 3, -4);
    rimLight.diffuse = Color3.FromHexString('#8ab4ff');
    rimLight.intensity = 0.5;

    const centerPoint = new PointLight('CenterPointLight', new Vector3(0, 0, 4), scene);
    centerPoint.diffuse = Color3.FromHexString('#ffd27a');
    centerPoint.intensity = 2.2;
    centerPoint.range = 18;

    // Root cabinet group positioned at [0, 0.2, 0]
    const cabinetGroup = new TransformNode('CabinetGroup', scene);
    cabinetGroup.position.set(0, 0.2, 0);
    cabinetGroupRef.current = cabinetGroup;

    // Backdrop panel at [0, 0, -1]
    const backdrop = MeshBuilder.CreatePlane(
      'BackdropPanel',
      {
        width: config.grid.reels * REEL_SPACING_X + 1.6,
        height: config.grid.rows * ROW_SPACING_Y + 1.4,
      },
      scene
    );
    backdrop.position.set(0, 0, -1);
    backdrop.parent = cabinetGroup;

    const backdropMat = new StandardMaterial('BackdropMat', scene);
    backdropMat.diffuseColor = Color3.FromHexString('#0f172a');
    backdropMat.specularColor = new Color3(0.05, 0.05, 0.05);
    backdropMat.roughness = 0.9;
    backdrop.material = backdropMat;

    // Reels
    motionRef.current = Array.from({ length: config.grid.reels }, () => ({
      offset: 0,
      velocityPerFrame: 0,
      stopped: true,
      settling: false,
    }));

    const handles = Array.from({ length: config.grid.reels }, (_, i) =>
      createReelNode(i, scene, cabinetGroup, config, visualOverrides)
    );
    reelNodesRef.current = handles;

    // Per-frame reel scroll & GSAP settle observer (replaces R3F useFrame)
    const renderObserver = scene.onBeforeRenderObservable.add(() => {
      const dt = babylonEngine.getDeltaTime() / 1000;
      const step = Math.min(dt, 0.05); // clamp long frames like PlayCanvas'deltaTime spikes

      for (let i = 0; i < handles.length; i++) {
        const m = motionRef.current[i];
        const handle = handles[i];
        if (!m || !handle) continue;

        if (!m.stopped) {
          // Integrate the legacy per-frame velocity (units/frame * 60fps).
          m.offset += m.velocityPerFrame * 60 * step;
          // Wrap one full cell so meshes recycle seamlessly (both directions).
          while (m.offset >= ROW_SPACING_Y) m.offset -= ROW_SPACING_Y;
          while (m.offset < 0) m.offset += ROW_SPACING_Y;
          handle.root.position.y = m.offset;
        } else if (m.settling && m.offset !== 0) {
          // GSAP-driven settle replaces pc.Application.tween: ease the residual
          // offset back to exact grid alignment when the reel stops.
          gsap.to(m, {
            offset: 0,
            duration: 0.25,
            ease: 'power2.out',
            onUpdate: () => {
              handle.root.position.y = m.offset;
            },
            onComplete: () => {
              m.settling = false;
            },
          });
          m.settling = false; // guard against re-launching the tween each frame
        }
      }
    });

    babylonEngine.runRenderLoop(() => {
      scene.render();
    });

    const resizeObserver = new ResizeObserver(() => {
      babylonEngine.resize();
    });
    resizeObserver.observe(canvas);

    return () => {
      resizeObserver.disconnect();
      scene.onBeforeRenderObservable.remove(renderObserver);
      paylineHandleRef.current?.dispose();
      paylineHandleRef.current = null;
      particlesHandleRef.current?.dispose();
      particlesHandleRef.current = null;
      handles.forEach((h) => h.dispose());
      reelNodesRef.current = [];
      backdropMat.dispose();
      backdrop.dispose();
      cabinetGroup.dispose();
      cabinetGroupRef.current = null;
      scene.dispose();
      babylonEngine.dispose();
      sceneRef.current = null;
    };
  }, [config, visualOverrides]);

  const spinning = state === 'WIND_UP' || state === 'SPINNING' || state === 'REEL_STOP';
  const showDim = highlight !== null;

  // ---- Sync symbol cells with spin state, result, and highlight ----------
  useEffect(() => {
    const handles = reelNodesRef.current;
    if (handles.length === 0) return;

    const { rows } = config.grid;
    const grid = result?.grid;

    handles.forEach((handle, reelIdx) => {
      const strip = config.reelStrips[reelIdx];
      const highlightedRow = highlight ? highlight.rowByReel[reelIdx] : -1;
      const dim = showDim && highlightedRow < 0;

      for (let r = 0; r < rows; r++) {
        // While spinning show pseudo-random filler from the strip; when stopped
        // show the evaluated grid window.
        const symbol =
          spinning || !grid
            ? strip[(r * 7 + reelIdx * 3) % strip.length]
            : grid[reelIdx][r];

        handle.cells[r]?.update({
          symbol,
          specials: config.specialSymbols,
          overrides: visualOverrides,
          highlight: highlightedRow === r,
          dim,
        });
      }
    });
  }, [config, result, spinning, highlight, showDim, visualOverrides]);

  // ---- Sync winning payline polyline -------------------------------------
  useEffect(() => {
    paylineHandleRef.current?.dispose();
    paylineHandleRef.current = null;

    const scene = sceneRef.current;
    const cabinetGroup = cabinetGroupRef.current;
    if (!scene || !cabinetGroup || !highlight || !result || spinning) return;

    paylineHandleRef.current = buildPaylineMeshes(
      scene,
      cabinetGroup,
      config,
      highlight.rowByReel
    );

    return () => {
      paylineHandleRef.current?.dispose();
      paylineHandleRef.current = null;
    };
  }, [config, highlight, result, spinning]);

  // ---- Sync floating particles -------------------------------------------
  const showParticles = particlesEnabled ?? config.floatingParticles?.enabled ?? false;
  useEffect(() => {
    particlesHandleRef.current?.dispose();
    particlesHandleRef.current = null;

    const scene = sceneRef.current;
    if (!scene) return;

    particlesHandleRef.current = createFloatingParticles(scene, {
      config: config.floatingParticles,
      enabled: showParticles,
    });

    return () => {
      particlesHandleRef.current?.dispose();
      particlesHandleRef.current = null;
    };
  }, [config, showParticles]);
  // ---- engine <-> react wiring -------------------------------------------
  useEffect(() => {
    const offs: (() => void)[] = [];
    offs.push(
      engine.on('state.changed', (_from, to) => {
        setState(to);
        const spinningNow = to === 'WIND_UP' || to === 'SPINNING' || to === 'REEL_STOP';
        if (to === 'WIND_UP') {
          // New spin: reset the physics clock and all reels to v = 0 (legacy
          // startSpin sets reel_velocity = 0), then run the exact ramp below.
          spinClockRef.current = 0;
          motionRef.current.forEach((m) => {
            m.velocityPerFrame = 0;
            m.stopped = false;
            m.settling = false;
          });
          sound.play('reelStart'); // legacy "Reel Start" cue
        }
        if (!spinningNow) {
          motionRef.current.forEach((m) => {
            if (!m.stopped) {
              m.stopped = true;
              m.settling = true;
              m.velocityPerFrame = 0;
            }
          });
        }
        if (to === 'IDLE') setHighlight(null);
      })
    );

    // Legacy phase events (windUp -> forward -> reverse drift) are surfaced
    // for presentation use (e.g. dust/pitch effects); the reels themselves
    // follow engine.reelVelocityAt(), which is the same curve analytically.
    offs.push(engine.on('spin.phase', () => undefined));
    offs.push(engine.on('result.received', (r) => setResult(r)));
    offs.push(
      engine.on('reel.stopped', (reel) => {
        const m = motionRef.current[reel];
        if (m) {
          // Legacy removeSpinAnimSymbols(N): that reel freezes where it is and
          // snaps back to grid alignment; remaining reels keep the shared
          // velocity curve until their own stop event.
          m.stopped = true;
          m.settling = true;
          m.velocityPerFrame = 0;
        }
        sound.play('reelStop'); // legacy "Reel Stop" fired per reel (frames 200..280)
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
    offs.push(engine.on('feature.freeSpinsAwarded', (n) => {
      setFreeSpins(n);
      sound.play('freeSpins');
    }));
    offs.push(engine.on('feature.bonusGameStarted', () => {
      setBonusPrompt(true);
      sound.play('bonusNearMiss'); // legacy "Near Miss" stinger on bonus tease
    }));
    offs.push(engine.on('win.calculated', (totalWin) => {
      if (totalWin <= 0) return;
      const totalBet = engine.lastResult?.totalBet ?? 1;
      const ratio = totalWin / totalBet;
      // Legacy WinManager picked "Win 1..5" by tier; map tiers onto cues.
      const cue: SlotSoundName =
        ratio >= 50 ? 'win5' : ratio >= 25 ? 'win4' : ratio >= 5 ? 'win3' : 'win1';
      sound.play(cue);
      if (ratio >= 5) sound.play('coinBurst'); // coinParticle.startEffect threshold
    }));
    return () => offs.forEach((off) => off());
  }, [engine, config, sound]);

  // Drive the FSM + numeric roll-ups from the render loop.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      engine.tick(dt);
      // Replicate the legacy velocity integration exactly: every frame the
      // shared reel velocity ramps (+0.005 up during wind-up, -0.008 down
      // afterwards, clamped to ±0.5). We poll the engine's analytic curve so
      // the numbers match PlayCanvas frame-for-frame at 60fps.
      const spinningNow =
        engine.state === 'WIND_UP' || engine.state === 'SPINNING' || engine.state === 'REEL_STOP';
      if (spinningNow) {
        spinClockRef.current += dt;
        const v = engine.reelVelocityAt(spinClockRef.current) / 60; // back to units/frame
        motionRef.current.forEach((m) => {
          if (!m.stopped) m.velocityPerFrame = v;
        });
      }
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

  const pickBonus = () => {
    const range = config.features.bonusGame?.prizeMultiplierRange ?? { min: 1, max: 5 };
    const mult = range.min + Math.random() * (range.max - range.min);
    engine.completeBonusGame(mult);
    setBonusPrompt(false);
  };

  return (
    <div style={{ position: 'relative', width: '100%', height: '100vh', background: 'linear-gradient(#150a2e, #2d1b4e)' }}>
      <canvas
        ref={canvasRef}
        style={{ display: 'block', width: '100%', height: '100%', outline: 'none' }}
      />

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
        <button style={btn} onClick={() => { sound.play('click'); engine.changeBet(-1); }} disabled={spinning}>−</button>
        <span style={{ minWidth: 120, textAlign: 'center' }}>{betIndexLabel}</span>
        <button style={btn} onClick={() => { sound.play('click'); engine.changeBet(1); }} disabled={spinning}>+</button>
        <button style={{ ...btn, background: '#7c3aed' }} onClick={() => { sound.play('click'); engine.spin(); }} disabled={spinning}>
          SPIN
        </button>
        <button style={btn} onClick={() => { sound.play('click'); engine.startAutoSpin(10); }} disabled={spinning}>AUTO ×10</button>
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
