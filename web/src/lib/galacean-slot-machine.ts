// galacean-slot-machine.ts
import {
  BlinnPhongMaterial,
  Camera,
  Color,
  DirectLight,
  Entity,
  MeshRenderer,
  PointLight,
  PrimitiveMesh,
  RenderFace,
  Script,
  UnlitMaterial,
  Vector3,
  WebGLEngine,
  Scene,
} from '@galacean/engine';
import { createSeededRng, SlotCoreEngine } from './slot-core';
import type { LineWin, SlotEngineEvents, SlotMachineConfig, SymbolId } from './slot-types';
import { createProceduralSymbol } from './galacean-symbols';

const REEL_SPACING_X = 1.6;
const ROW_SPACING_Y = 1.6;

function reelX(reel: number, totalReels: number): number {
  return (reel - (totalReels - 1) / 2) * REEL_SPACING_X;
}

function rowY(row: number, totalRows: number): number {
  return ((totalRows - 1) / 2 - row) * ROW_SPACING_Y;
}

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

/**
 * Matches Babylon's BackEase(amplitude = 1.8) EasingMode.EASEOUT
 */
function backEaseOut(t: number, amplitude = 1.8): number {
  const s = amplitude;
  const p = t - 1;
  return p * p * ((s + 1) * p + s) + 1;
}

export interface GalaceanProceduralSymbolHandle {
  root: Entity;
  setSymbol: (symbolId: SymbolId) => void;
  setHighlight: (highlighted: boolean) => void;
  setDimmed: (dimmed: boolean) => void;
  tick: (elapsedSeconds: number) => void;
  dispose: () => void;
}

interface ReelBounceTween {
  active: boolean;
  elapsed: number;
  duration: number;
  fromY: number;
  toY: number;
  amplitude: number;
  onComplete?: () => void;
}

interface ReelColumnVisual {
  root: Entity;
  offset: number;
  velocityPerFrame: number;
  stopped: boolean;
  settling: boolean;
  bounceTween: ReelBounceTween | null;
  cells: GalaceanProceduralSymbolHandle[];
}

interface AmbientParticle {
  root: Entity;
  leftMat: UnlitMaterial;
  rightMat: UnlitMaterial;
  seed: number;
  age: number;
  lifetime: number;
  fadeElapsed: number;
  fadeDuration: number;
}

interface CoinParticle {
  entity: Entity;
  velocity: Vector3;
  spinSpeed: Vector3;
  age: number;
  maxAge: number;
}

export interface GalaceanSlotMachineOptions {
  canvas: HTMLCanvasElement;
  /** Optional overlay container for HUD & Modals; defaults to canvas.parentElement */
  uiContainer?: HTMLElement;
  config: SlotMachineConfig;
  seed?: number;
  onSoundCue?: (cue: SlotEngineEvents['sound:cue']['cue']) => void;
}

class SlotFrameDriver extends Script {
  onTick?: (dt: number) => void;

  override onUpdate(deltaTime: number): void {
    // Galacean passes deltaTime in seconds
    this.onTick?.(deltaTime);
  }
}

export class Galacean3DSlotMachine {
  public readonly engine: WebGLEngine;
  public readonly scene: Scene;
  public readonly core: SlotCoreEngine;

  private readonly config: SlotMachineConfig;
  private readonly rootEntity: Entity;
  private readonly cabinetRoot: Entity;
  private readonly reelColumns: ReelColumnVisual[] = [];
  private readonly unsubscribers: (() => void)[] = [];

  private paylineRoot: Entity | null = null;
  private paylineEntities: Entity[] = [];
  private paylineMat: UnlitMaterial | null = null;

  private soundBuffers: Partial<Record<SlotEngineEvents['sound:cue']['cue'], AudioBuffer>> = {};
  private audioCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;

  private ambientParticles: AmbientParticle[] = [];
  private coinParticles: CoinParticle[] = [];
  private coinMat: BlinnPhongMaterial;

  private hudRoot: HTMLDivElement;
  private spinClock = 0;
  private elapsedClock = 0;
  private resizeObserver: ResizeObserver;
  private isDisposed = false;

  private constructor(
    engine: WebGLEngine,
    options: GalaceanSlotMachineOptions
  ) {
    const { canvas, uiContainer, config, seed, onSoundCue } = options;
    this.engine = engine;
    this.config = config;
    this.core = new SlotCoreEngine(
      config,
      seed !== undefined ? createSeededRng(seed) : Math.random
    );

    // Match hardware scaling up to 2x DPR
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.engine.canvas.width = canvas.clientWidth * dpr;
    this.engine.canvas.height = canvas.clientHeight * dpr;

    this.setupAudio();

    this.scene = this.engine.sceneManager.activeScene;
    this.scene.background.solidColor.set(0.06, 0.03, 0.14, 1);

    // Ambient lighting (replaces Babylon HemisphericLight)
    this.scene.ambientLight.diffuseSolidColor.set(0.45, 0.45, 0.55, 1);
    this.scene.ambientLight.diffuseIntensity = 0.55;

    this.rootEntity = this.scene.createRootEntity('SlotMachineRoot');

    // 2. Camera & Lighting (Galacean is natively right-handed)
    const cameraEntity = this.rootEntity.createChild('SlotCamera');
    cameraEntity.transform.setPosition(0, 0.2, 9.5);
    cameraEntity.transform.lookAt(new Vector3(0, 0.2, 0));
    const camera = cameraEntity.addComponent(Camera);
    camera.fieldOfView = 45; // Galacean uses degrees

    const keyLightEntity = this.rootEntity.createChild('KeyLight');
    keyLightEntity.transform.setPosition(5, 8, 5);
    keyLightEntity.transform.lookAt(new Vector3(0, 0, 0));
    const keyLight = keyLightEntity.addComponent(DirectLight);

    const rimLightEntity = this.rootEntity.createChild('RimLight');
    rimLightEntity.transform.setPosition(-5, 3, -4);
    rimLightEntity.transform.lookAt(new Vector3(0, 0, 0));
    const rimLight = rimLightEntity.addComponent(DirectLight);
    rimLight.color = hexToColor('#8ab4ff');

    const centerGlowEntity = this.rootEntity.createChild('CenterGlow');
    centerGlowEntity.transform.setPosition(0, 0.2, 4);
    const centerGlow = centerGlowEntity.addComponent(PointLight);
    centerGlow.color = hexToColor(config.theme.accentColor);
    centerGlow.distance = 18;

    // 3. Cabinet & Reels
    this.cabinetRoot = this.rootEntity.createChild('CabinetRoot');
    this.cabinetRoot.transform.setPosition(0, 0.2, 0);

    this.buildCabinetBacking();
    this.buildReels();

    // 4. Shared Coin Burst Material & Ambient Particles
    this.coinMat = new BlinnPhongMaterial(this.engine);
    this.coinMat.baseColor = hexToColor('#fbbf24');
    this.coinMat.emissiveColor = hexToColor('#b45309').scale(0.5);

    if (config.theme.ambientParticles.enabled) {
      this.buildAmbientParticles();
    }

    // 5. HUD & Modals Overlay
    const host = uiContainer ?? canvas.parentElement ?? document.body;
    if (getComputedStyle(host).position === 'static') {
      host.style.position = 'relative';
    }
    this.hudRoot = document.createElement('div');
    this.hudRoot.style.cssText =
      'position:absolute;inset:0;pointer-events:none;font-family:system-ui,-apple-system,sans-serif;overflow:hidden;user-select:none;';
    host.appendChild(this.hudRoot);
    this.buildHudAndModals(onSoundCue);

    // 6. Wire Core Events to 3D Scene
    this.bindSceneEvents(onSoundCue);

    // 7. Render Loop & Resize Handling
    const driver = this.rootEntity.addComponent(SlotFrameDriver);
    driver.onTick = (rawDt: number) => {
      const dt = Math.min(rawDt, 0.05);
      this.elapsedClock += dt;
      this.core.tick(dt);
      this.updateReels(dt);
      this.updateAmbientParticles(dt);
      this.updateCoinParticles(dt);
    };

    this.engine.run();

    this.resizeObserver = new ResizeObserver(() => {
      if (!this.isDisposed) {
        this.engine.canvas.resizeByClientSize();
      }
    });
    this.resizeObserver.observe(canvas);
  }

  /**
   * Async factory (WebGLEngine.create is asynchronous in Galacean)
   */
  public static async create(
    options: GalaceanSlotMachineOptions
  ): Promise<Galacean3DSlotMachine> {
    const engine = await WebGLEngine.create({
      canvas: options.canvas,
      graphicDeviceOptions: {
        alpha: true,
        premultipliedAlpha: false,
        preserveDrawingBuffer: true,
      },
    });
    return new Galacean3DSlotMachine(engine, options);
  }

  // ---- Audio (Web Audio API replacement for Babylon AudioEngineV2) ---------

  private setupAudio(): void {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.audioCtx = new AudioCtx();
    this.masterGain = this.audioCtx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 1;
    this.masterGain.connect(this.audioCtx.destination);
  }

  public async initSounds(): Promise<void> {
    if (!this.audioCtx) {
      this.setupAudio();
    }
    if (!this.audioCtx) return;

    const soundFiles: Record<SlotEngineEvents['sound:cue']['cue'], string> = {
      click: '/sounds/click.mp3',
      reelStart: '/sounds/spin-start.mp3',
      reelStop: '/sounds/reel-stop.mp3',
      nearMiss: '/sounds/win.mp3',
      winSmall: '/sounds/win.mp3',
      winMedium: '/sounds/win.mp3',
      winBig: '/sounds/win.mp3',
      freeSpins: '/sounds/win.mp3',
      coinBurst: '/sounds/coin-burst.mp3',
    };

    await Promise.all(
      Object.entries(soundFiles).map(async ([cue, url]) => {
        try {
          const res = await fetch(url);
          const arrayBuf = await res.arrayBuffer();
          this.soundBuffers[cue as SlotEngineEvents['sound:cue']['cue']] =
            await this.audioCtx!.decodeAudioData(arrayBuf);
        } catch {
          // Fallback to synth cue if audio file is unavailable
        }
      })
    );
  }

  private playCue(cue: SlotEngineEvents['sound:cue']['cue']): void {
    if (this.muted) return;
    const buffer = this.soundBuffers[cue];
    if (buffer && this.audioCtx && this.masterGain) {
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume();
      }
      const source = this.audioCtx.createBufferSource();
      source.buffer = buffer;
      source.connect(this.masterGain);
      source.start();
    } else {
      this.playSynthCue(cue);
    }
  }

  private playSynthCue(cue: SlotEngineEvents['sound:cue']['cue']): void {
    if (!this.audioCtx || !this.masterGain) {
      this.setupAudio();
    }
    if (!this.audioCtx || !this.masterGain) return;

    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }

    const ctx = this.audioCtx;
    const dest = this.masterGain;
    const now = ctx.currentTime;

    const playTone = (
      freqStart: number,
      freqEnd: number,
      duration: number,
      type: OscillatorType = 'sine',
      gainPeak = 0.14,
      delay = 0
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now + delay);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(freqEnd, now + delay + duration);
      }

      gain.gain.setValueAtTime(0.001, now + delay);
      gain.gain.linearRampToValueAtTime(gainPeak, now + delay + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(now + delay);
      osc.stop(now + delay + duration + 0.02);
    };

    switch (cue) {
      case 'click':
        playTone(800, 480, 0.045, 'triangle', 0.12);
        break;
      case 'reelStart':
        playTone(180, 540, 0.24, 'sawtooth', 0.09);
        break;
      case 'reelStop':
        playTone(155, 68, 0.11, 'square', 0.14);
        break;
      case 'nearMiss':
        playTone(440, 466.16, 0.16, 'triangle', 0.14, 0);
        playTone(554.37, 622.25, 0.26, 'triangle', 0.16, 0.14);
        break;
      case 'winSmall':
        [523.25, 659.25, 783.99].forEach((freq, i) => {
          playTone(freq, freq, 0.16, 'triangle', 0.14, i * 0.07);
        });
        break;
      case 'winMedium':
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
          playTone(freq, freq, 0.2, 'triangle', 0.16, i * 0.075);
        });
        break;
      case 'winBig':
        [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((freq, i) => {
          playTone(freq, freq * 1.01, 0.28, 'triangle', 0.17, i * 0.08);
          playTone(freq * 0.5, freq * 0.5, 0.28, 'sine', 0.12, i * 0.08);
        });
        break;
      case 'freeSpins':
        [587.33, 739.99, 880, 1174.66, 1479.98].forEach((freq, i) => {
          playTone(freq, freq * 1.03, 0.26, 'sine', 0.15, i * 0.085);
        });
        break;
      case 'coinBurst':
        [1318.5, 1760, 2093, 2637, 2093].forEach((freq, i) => {
          playTone(freq, freq * 1.02, 0.14, 'sine', 0.12, i * 0.055);
        });
        break;
    }
  }

  // ---- Cabinet & Reels -----------------------------------------------------

  private createBoxEntity(
    name: string,
    parent: Entity,
    width: number,
    height: number,
    depth: number,
    material: BlinnPhongMaterial | UnlitMaterial,
    x: number,
    y: number,
    z: number
  ): Entity {
    const entity = parent.createChild(name);
    entity.transform.setPosition(x, y, z);
    const renderer = entity.addComponent(MeshRenderer);
    renderer.mesh = PrimitiveMesh.createCuboid(this.engine, width, height, depth);
    renderer.setMaterial(material);
    return entity;
  }

  private buildCabinetBacking(): void {
    const { reels, rows } = this.config.grid;
    const width = reels * REEL_SPACING_X + 1.6;
    const height = rows * ROW_SPACING_Y + 1.4;
    const visibleHalfH = (rows * ROW_SPACING_Y) / 2;

    const backMat = new BlinnPhongMaterial(this.engine);
    backMat.baseColor = hexToColor(this.config.theme.cabinetColor);
    backMat.specularColor = new Color(0.1, 0.1, 0.15, 1);

    this.createBoxEntity('CabinetBack', this.cabinetRoot, width, height, 0.3, backMat, 0, 0, -1.05);

    const hoodHeight = 0.9;
    this.createBoxEntity(
      'CabinetHoodTop',
      this.cabinetRoot,
      width + 0.3,
      hoodHeight,
      1.5,
      backMat,
      0,
      visibleHalfH + hoodHeight / 2 + 0.15,
      -0.25
    );
    this.createBoxEntity(
      'CabinetHoodBot',
      this.cabinetRoot,
      width + 0.3,
      hoodHeight,
      1.5,
      backMat,
      0,
      -(visibleHalfH + hoodHeight / 2 + 0.15),
      -0.25
    );

    const trimMat = new BlinnPhongMaterial(this.engine);
    trimMat.baseColor = hexToColor(this.config.theme.accentColor);
    trimMat.emissiveColor = hexToColor(this.config.theme.accentColor).scale(0.25);

    this.createBoxEntity(
      'TrimTop',
      this.cabinetRoot,
      width + 0.35,
      0.14,
      1.55,
      trimMat,
      0,
      visibleHalfH + 0.15,
      -0.25
    );
    this.createBoxEntity(
      'TrimBot',
      this.cabinetRoot,
      width + 0.35,
      0.14,
      1.55,
      trimMat,
      0,
      -(visibleHalfH + 0.15),
      -0.25
    );
  }

  private buildReels(): void {
    const { reels, rows } = this.config.grid;
    const poolCount = rows + 2;

    for (let r = 0; r < reels; r++) {
      const x = reelX(r, reels);
      const colRoot = this.cabinetRoot.createChild(`Reel_${r}`);

      const barMat = new BlinnPhongMaterial(this.engine);
      barMat.baseColor = hexToColor('#1e293b');
      this.createBoxEntity(
        `ReelBar_${r}`,
        colRoot,
        REEL_SPACING_X * 0.92,
        rows * ROW_SPACING_Y + 0.25,
        0.25,
        barMat,
        x,
        0,
        -0.65
      );

      const strip = this.config.reelStrips[r];
      const cells: GalaceanProceduralSymbolHandle[] = [];
      for (let idx = 0; idx < poolCount; idx++) {
        const symId = strip[(idx + r * 3) % strip.length];
        const yPos = ((poolCount - 1) / 2 - idx) * ROW_SPACING_Y;
        const cell = createProceduralSymbol(
          `Symbol_${r}_${idx}`,
          symId,
          this.config.specialSymbols,
          new Vector3(x, yPos, 0),
          colRoot,
          this.engine
        );
        const isVisibleRow = idx >= 1 && idx <= rows;
        cell.root.isActive = isVisibleRow;
        cells.push(cell);
      }

      this.reelColumns.push({
        root: colRoot,
        offset: 0,
        velocityPerFrame: 0,
        stopped: true,
        settling: false,
        bounceTween: null,
        cells,
      });
    }
  }

  private updateReels(dt: number): void {
    const spinning = this.core.isSpinning();
    if (spinning) {
      this.spinClock += dt;
      const v = this.core.getReelVelocityAt(this.spinClock);
      this.reelColumns.forEach((col) => {
        if (!col.stopped) {
          col.velocityPerFrame = v;
        }
      });
    }

    const { rows } = this.config.grid;
    const poolCount = rows + 2;
    const halfSpan = (poolCount * ROW_SPACING_Y) / 2;
    const fullSpan = poolCount * ROW_SPACING_Y;
    const visibleClipY = (rows * ROW_SPACING_Y) / 2 + 0.35;

    this.reelColumns.forEach((col, reelIdx) => {
      // Update BackEase reel bounce tween if active
      if (col.bounceTween && col.bounceTween.active) {
        const tw = col.bounceTween;
        tw.elapsed += dt;
        const progress = Math.min(tw.elapsed / tw.duration, 1);
        const eased = backEaseOut(progress, tw.amplitude);
        col.root.transform.position.y = tw.fromY + (tw.toY - tw.fromY) * eased;

        if (progress >= 1) {
          col.root.transform.position.y = tw.toY;
          tw.active = false;
          col.bounceTween = null;
          tw.onComplete?.();
        }
      }

      if (!col.stopped) {
        const deltaY = col.velocityPerFrame * 60 * dt;
        const strip = this.config.reelStrips[reelIdx];

        col.cells.forEach((cell) => {
          cell.root.transform.position.y += deltaY;

          if (cell.root.transform.position.y <= -halfSpan) {
            cell.root.transform.position.y += fullSpan;
            cell.setSymbol(strip[Math.floor(Math.random() * strip.length)]);
          } else if (cell.root.transform.position.y > halfSpan) {
            cell.root.transform.position.y -= fullSpan;
            cell.setSymbol(strip[Math.floor(Math.random() * strip.length)]);
          }

          cell.root.isActive = Math.abs(cell.root.transform.position.y) <= visibleClipY;
        });
      }

      col.cells.forEach((cell) => cell.tick(this.elapsedClock));
    });
  }

  private showPaylineHighlight(win: LineWin): void {
    this.clearPaylineHighlight();
    const { reels, rows } = this.config.grid;

    this.reelColumns.forEach((col, rIdx) => {
      const winRow = win.rows[rIdx];
      col.cells.forEach((cell, cellIdx) => {
        const logicalRow = cellIdx - 1;
        const isWinningCell = logicalRow === winRow && rIdx < win.count;
        cell.setHighlight(isWinningCell);
        cell.setDimmed(!isWinningCell);
      });
    });

    this.paylineRoot = this.cabinetRoot.createChild('PaylineBeamRoot');

    this.paylineMat = new UnlitMaterial(this.engine);
    this.paylineMat.baseColor = hexToColor(this.config.theme.paylineColor, 0.92);
    this.paylineMat.isTransparent = true;

    for (let r = 0; r < reels - 1; r++) {
      const x1 = reelX(r, reels);
      const y1 = rowY(win.rows[r], rows);
      const x2 = reelX(r + 1, reels);
      const y2 = rowY(win.rows[r + 1], rows);
      const len = Math.hypot(x2 - x1, y2 - y1);

      const seg = this.paylineRoot.createChild(`PaylineSeg_${r}`);
      seg.transform.setPosition((x1 + x2) / 2, (y1 + y2) / 2, 0.85);
      // Galacean rotation uses degrees
      seg.transform.rotation.z = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;

      const renderer = seg.addComponent(MeshRenderer);
      renderer.mesh = PrimitiveMesh.createPlane(this.engine, len, 0.1);
      // PrimitiveMesh.createPlane faces +Y in Galacean; rotate +90 deg on X to face +Z camera
      seg.transform.rotation.x = 90;
      renderer.setMaterial(this.paylineMat);
      this.paylineEntities.push(seg);
    }
  }

  private clearPaylineHighlight(): void {
    this.reelColumns.forEach((col) => {
      col.cells.forEach((cell) => {
        cell.setHighlight(false);
        cell.setDimmed(false);
      });
    });

    this.paylineEntities.forEach((e) => e.destroy());
    this.paylineEntities = [];
    this.paylineMat?.destroy();
    this.paylineMat = null;
    this.paylineRoot?.destroy();
    this.paylineRoot = null;
  }

  // ---- Ambient Particles & Coin Bursts -------------------------------------

  private buildAmbientParticles(): void {
    const { count, colors } = this.config.theme.ambientParticles;
    const palette = colors.length > 0 ? colors : ['#c084fc', '#fde047'];

    for (let i = 0; i < count; i++) {
      const root = this.rootEntity.createChild(`AmbientParticle_${i}`);
      const c0 = palette[i % palette.length];
      const c1 = palette[(i + 1) % palette.length];

      const leftMat = new UnlitMaterial(this.engine);
      leftMat.baseColor = hexToColor(c0, 0.8);
      leftMat.isTransparent = true;
      leftMat.renderFace = RenderFace.Double;

      const rightMat = new UnlitMaterial(this.engine);
      rightMat.baseColor = hexToColor(c1, 0.8);
      rightMat.isTransparent = true;
      rightMat.renderFace = RenderFace.Double;

      const wingL = root.createChild(`AmbWingL_${i}`);
      wingL.transform.setRotation(90, 0, (0.55 * 180) / Math.PI);
      const rendL = wingL.addComponent(MeshRenderer);
      rendL.mesh = PrimitiveMesh.createPlane(this.engine, 0.16, 0.26);
      rendL.setMaterial(leftMat);

      const wingR = root.createChild(`AmbWingR_${i}`);
      wingR.transform.setRotation(90, 0, (-0.55 * 180) / Math.PI);
      const rendR = wingR.addComponent(MeshRenderer);
      rendR.mesh = PrimitiveMesh.createPlane(this.engine, 0.16, 0.26);
      rendR.setMaterial(rightMat);

      this.ambientParticles.push({
        root,
        leftMat,
        rightMat,
        seed: i * 1.43 + Math.random(),
        age: Math.random() * 4,
        lifetime: 6 + Math.random() * 6,
        fadeElapsed: 0.45,
        fadeDuration: 0.45,
      });
    }
  }

  private updateAmbientParticles(dt: number): void {
    const t = this.elapsedClock;
    this.ambientParticles.forEach((p) => {
      p.age += dt;
      if (p.age >= p.lifetime) {
        p.age = 0;
        p.lifetime = 6 + Math.random() * 6;
        p.fadeElapsed = 0;
      }

      if (p.fadeElapsed < p.fadeDuration) {
        p.fadeElapsed = Math.min(p.fadeElapsed + dt, p.fadeDuration);
        const alpha = (p.fadeElapsed / p.fadeDuration) * 0.8;
        p.leftMat.baseColor.a = alpha;
        p.rightMat.baseColor.a = alpha;
      }

      p.root.transform.setPosition(
        Math.sin(t * 0.65 + p.seed * 2.1) * 4.6,
        Math.sin(t * 1.3 + p.seed) * 0.45 + Math.cos(t * 0.35 + p.seed) * 1.8,
        Math.cos(t * 0.5 + p.seed * 1.7) * 1.2 + 0.5
      );
      p.root.transform.rotation.y =
        ((Math.cos(t * 0.65 + p.seed * 2.1) > 0 ? 0.35 : -0.35) * 180) / Math.PI;
      p.root.transform.scale.x = 0.55 + Math.abs(Math.sin(t * 5.0 + p.seed * 3)) * 0.45;
    });
  }

  private spawnCoinBurst(count = 28): void {
    for (let i = 0; i < count; i++) {
      const coin = this.rootEntity.createChild(`Coin_${Date.now()}_${i}`);
      coin.transform.setPosition((Math.random() - 0.5) * 2.5, -0.5, 1.5);
      const renderer = coin.addComponent(MeshRenderer);
      renderer.mesh = PrimitiveMesh.createCylinder(this.engine, 0.18, 0.18, 0.07, 16);
      renderer.setMaterial(this.coinMat);

      this.coinParticles.push({
        entity: coin,
        velocity: new Vector3(
          (Math.random() - 0.5) * 6.5,
          4.5 + Math.random() * 4.5,
          (Math.random() - 0.2) * 2.5
        ),
        spinSpeed: new Vector3(
          ((Math.random() * 10) * 180) / Math.PI,
          ((Math.random() * 10) * 180) / Math.PI,
          ((Math.random() * 10) * 180) / Math.PI
        ),
        age: 0,
        maxAge: 1.6 + Math.random() * 0.6,
      });
    }
  }

  private updateCoinParticles(dt: number): void {
    for (let i = this.coinParticles.length - 1; i >= 0; i--) {
      const c = this.coinParticles[i];
      c.age += dt;
      if (c.age >= c.maxAge) {
        c.entity.destroy();
        this.coinParticles.splice(i, 1);
        continue;
      }
      c.velocity.y -= 11.5 * dt;
      const pos = c.entity.transform.position;
      pos.set(
        pos.x + c.velocity.x * dt,
        pos.y + c.velocity.y * dt,
        pos.z + c.velocity.z * dt
      );
      const rot = c.entity.transform.rotation;
      rot.set(
        rot.x + c.spinSpeed.x * dt,
        rot.y + c.spinSpeed.y * dt,
        rot.z + c.spinSpeed.z * dt
      );
    }
  }

  // ---- HUD & Modals (1:1 visual & behavioral replica of Babylon GUI) -------

  private buildHudAndModals(
    onSoundCue?: (cue: SlotEngineEvents['sound:cue']['cue']) => void
  ): void {
    const ui = this.hudRoot;

    // Top Left: Title & Phase Status
    const topLeft = document.createElement('div');
    topLeft.style.cssText = `position:absolute;left:16px;top:16px;width:340px;height:54px;border-radius:12px;border:1px solid ${this.config.theme.accentColor};background:rgba(15,23,42,0.8);display:flex;align-items:center;justify-content:center;color:#f8fafc;font-size:16px;font-weight:bold;`;
    topLeft.textContent = `${this.config.name}  •  Ready`;
    ui.appendChild(topLeft);

    // Top Center: Free Spins Badge
    const freeSpinsBadge = document.createElement('div');
    freeSpinsBadge.style.cssText =
      'position:absolute;left:50%;top:18px;transform:translateX(-50%);width:200px;height:44px;border-radius:22px;border:2px solid #fbbf24;background:rgba(124,58,237,0.9);display:none;align-items:center;justify-content:center;color:#fde047;font-size:15px;font-weight:bold;';
    freeSpinsBadge.textContent = 'FREE SPINS: 0';
    ui.appendChild(freeSpinsBadge);

    // Top Right: Balance & Win Readouts
    const topRight = document.createElement('div');
    topRight.style.cssText = `position:absolute;right:16px;top:16px;width:290px;height:54px;border-radius:12px;border:1px solid ${this.config.theme.accentColor};background:rgba(15,23,42,0.8);display:flex;align-items:center;justify-content:center;color:#fde047;font-size:15px;font-weight:bold;`;
    topRight.textContent = `BAL: ${this.core.getDisplayedBalance()}   |   WIN: 0`;
    ui.appendChild(topRight);

    // Mute Toggle Button
    const muteBtn = document.createElement('button');
    muteBtn.style.cssText =
      'pointer-events:auto;cursor:pointer;position:absolute;right:316px;top:16px;width:88px;height:54px;border-radius:12px;border:1px solid #f8fafc;background:rgba(15,23,42,0.8);color:#f8fafc;font-size:13px;font-weight:bold;';
    muteBtn.textContent = 'SOUND: ON';
    ui.appendChild(muteBtn);

    muteBtn.addEventListener('click', () => {
      this.muted = !this.muted;
      if (this.masterGain) {
        this.masterGain.gain.value = this.muted ? 0 : 1;
      }
      muteBtn.textContent = this.muted ? 'SOUND: OFF' : 'SOUND: ON';
      muteBtn.style.color = this.muted ? '#94a3b8' : '#f8fafc';
      muteBtn.style.borderColor = this.muted ? '#94a3b8' : '#f8fafc';
      muteBtn.style.background = this.muted
        ? 'rgba(30, 41, 59, 0.65)'
        : 'rgba(15, 23, 42, 0.8)';

      if (!this.muted) {
        this.playCue('click');
        onSoundCue?.('click');
      }
    });

    // Bottom Control Bar
    const bottomBar = document.createElement('div');
    bottomBar.style.cssText =
      'pointer-events:auto;position:absolute;left:50%;bottom:16px;transform:translateX(-50%);width:780px;max-width:96vw;height:66px;border-radius:16px;border:1px solid #334155;background:rgba(15,23,42,0.88);display:flex;align-items:center;justify-content:center;gap:10px;padding:0 12px;box-sizing:border-box;';
    ui.appendChild(bottomBar);

    const makeBtn = (label: string, width: string, bg: string) => {
      const btn = document.createElement('button');
      btn.style.cssText = `cursor:pointer;width:${width};height:44px;color:#ffffff;background:${bg};border-radius:10px;border:none;font-size:14px;font-weight:bold;`;
      btn.textContent = label;
      return btn;
    };

    const paytableBtn = makeBtn('PAYS', '78px', '#334155');
    const decBetBtn = makeBtn('−', '44px', '#334155');
    const betLabel = document.createElement('div');
    betLabel.style.cssText =
      'width:155px;height:44px;color:#e2e8f0;font-size:14px;font-weight:bold;display:flex;align-items:center;justify-content:center;';
    betLabel.textContent = `${this.core.getLineBet()}/line (${this.core.getTotalBet()})`;

    const incBetBtn = makeBtn('+', '44px', '#334155');
    const maxBetBtn = makeBtn('MAX', '68px', '#475569');
    const spinBtn = makeBtn('SPIN', '130px', this.config.theme.primaryColor);
    const autoBtn = makeBtn('AUTO ×10', '110px', '#1d4ed8');

    bottomBar.append(paytableBtn, decBetBtn, betLabel, incBetBtn, maxBetBtn, spinBtn, autoBtn);

    // 3-Page Paytable Modal
    const paytableModal = document.createElement('div');
    paytableModal.style.cssText = `pointer-events:auto;position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:540px;max-width:92vw;height:420px;border-radius:18px;border:2px solid ${this.config.theme.accentColor};background:rgba(15,23,42,0.96);display:none;flex-direction:column;justify-content:space-between;padding:18px 24px;box-sizing:border-box;`;
    ui.appendChild(paytableModal);

    let payPage = 1;
    const payHeader = document.createElement('div');
    payHeader.style.cssText =
      'color:#fbbf24;font-size:18px;font-weight:bold;text-align:center;height:36px;';
    paytableModal.appendChild(payHeader);

    const payBody = document.createElement('pre');
    payBody.style.cssText =
      'color:#e2e8f0;font-size:14px;line-height:1.6;white-space:pre-wrap;font-family:inherit;margin:0;text-align:center;';
    paytableModal.appendChild(payBody);

    const renderPayPage = (page: number) => {
      payPage = page;
      payHeader.textContent = `PAYTABLE — PAGE ${page} / 3`;
      if (page === 1) {
        payBody.textContent =
          'HIGH SYMBOLS (Line Bet Multipliers)\n\n' +
          'Pot of Gold:   2x = 3   |   3x = 40   |   4x = 225   |   5x = 1200\n' +
          'Lucky Seven:   2x = 2   |   3x = 30   |   4x = 150   |   5x = 500\n' +
          'Unicorn:       2x = 2   |   3x = 25   |   4x = 100   |   5x = 300\n' +
          'Horseshoe:     3x = 20  |   4x = 80   |   5x = 200';
      } else if (page === 2) {
        payBody.textContent =
          'CHARM SYMBOLS (Line Bet Multipliers)\n\n' +
          'Lucky Penny:   3x = 20  |   4x = 75   |   5x = 200\n' +
          'Shooting Star: 3x = 15  |   4x = 50   |   5x = 100\n' +
          'Golden Key:    3x = 15  |   4x = 50   |   5x = 100\n' +
          'Top Hat:       3x = 10  |   4x = 25   |   5x = 50';
      } else {
        payBody.textContent =
          'SPECIAL SYMBOLS & FEATURES\n\n' +
          'Four-Leaf Clover (Wild): Substitutes for any standard symbol.\n' +
          'Golden Acorn (Scatter): 3+ anywhere awards 10 Free Spins.\n' +
          'Mystery Box (Bonus): 3 on an active payline triggers Pick-a-Box.\n' +
          `Active Paylines: ${this.config.paylines.length} fixed lines.`;
      }
    };
    renderPayPage(1);

    const payNav = document.createElement('div');
    payNav.style.cssText = 'display:flex;justify-content:center;gap:14px;height:44px;';
    const prevPageBtn = makeBtn('◀ PREV', '110px', '#334155');
    const closePayBtn = makeBtn('CLOSE', '110px', '#dc2626');
    const nextPageBtn = makeBtn('NEXT ▶', '110px', '#334155');
    payNav.append(prevPageBtn, closePayBtn, nextPageBtn);
    paytableModal.appendChild(payNav);

    // Bonus Pick-a-Box Modal
    const bonusModal = document.createElement('div');
    bonusModal.style.cssText =
      'pointer-events:auto;position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:480px;max-width:92vw;height:280px;border-radius:18px;border:2px solid #34d399;background:rgba(6,78,59,0.95);display:none;flex-direction:column;align-items:center;justify-content:space-around;padding:18px;box-sizing:border-box;';
    ui.appendChild(bonusModal);

    const bonusTitle = document.createElement('div');
    bonusTitle.style.cssText = 'color:#fde047;font-size:18px;font-weight:bold;';
    bonusTitle.textContent = 'BONUS GAME! PICK A MYSTERY CHARM';
    bonusModal.appendChild(bonusTitle);

    const bonusBoxRow = document.createElement('div');
    bonusBoxRow.style.cssText = 'display:flex;gap:18px;';
    bonusModal.appendChild(bonusBoxRow);

    const bonusButtons: HTMLButtonElement[] = [];
    for (let b = 0; b < this.config.bonusGame.pickCount; b++) {
      const boxBtn = makeBtn(`CHARM #${b + 1}`, '125px', '#059669');
      boxBtn.style.height = '90px';
      boxBtn.addEventListener('click', () => {
        const won = this.core.pickBonusBox(b);
        if (won !== null) {
          boxBtn.textContent = `+${won}!`;
          setTimeout(() => {
            bonusModal.style.display = 'none';
          }, 900);
        }
      });
      bonusButtons.push(boxBtn);
      bonusBoxRow.appendChild(boxBtn);
    }

    // Button Click Wiring
    decBetBtn.addEventListener('click', () => this.core.changeBetStep(-1));
    incBetBtn.addEventListener('click', () => this.core.changeBetStep(1));
    maxBetBtn.addEventListener('click', () => this.core.setMaxBet());

    spinBtn.addEventListener('click', () => {
      if (this.core.isSpinning()) {
        this.core.slamStop();
      } else {
        this.core.spin();
      }
    });

    autoBtn.addEventListener('click', () => {
      const { active } = this.core.getAutoSpinState();
      if (active) {
        this.core.stopAutoSpin();
      } else {
        this.core.startAutoSpin(this.config.bets.autoSpinOptions[0] ?? 10);
      }
    });

    paytableBtn.addEventListener('click', () => {
      this.playCue('click');
      onSoundCue?.('click');
      renderPayPage(1);
      paytableModal.style.display = 'flex';
    });

    prevPageBtn.addEventListener('click', () => {
      this.playCue('click');
      onSoundCue?.('click');
      renderPayPage(payPage === 1 ? 3 : payPage - 1);
    });
    nextPageBtn.addEventListener('click', () => {
      this.playCue('click');
      onSoundCue?.('click');
      renderPayPage(payPage === 3 ? 1 : payPage + 1);
    });
    closePayBtn.addEventListener('click', () => {
      this.playCue('click');
      onSoundCue?.('click');
      paytableModal.style.display = 'none';
    });

    // Core Engine -> HUD Sync
    this.unsubscribers.push(
      this.core.on('phase:change', ({ to }) => {
        const labels: Record<string, string> = {
          IDLE: 'Ready',
          WIND_UP: 'Spinning…',
          SPINNING: 'Spinning…',
          REEL_STOPPING: 'Stopping…',
          PAYLINE_SHOW: 'Winner!',
          BONUS_PICK: 'Bonus Pick!',
          FREE_SPINS_INTRO: 'Free Spins!',
        };
        topLeft.textContent = `${this.config.name}  •  ${labels[to] ?? to}`;
        spinBtn.textContent = this.core.isSpinning() ? 'STOP' : 'SPIN';
      }),
      this.core.on('balance:update', ({ displayedBalance }) => {
        topRight.textContent = `BAL: ${Math.round(displayedBalance)}   |   WIN: ${Math.round(
          this.core.getDisplayedWin()
        )}`;
      }),
      this.core.on('win:update', ({ displayedWin }) => {
        topRight.textContent = `BAL: ${Math.round(
          this.core.getDisplayedBalance()
        )}   |   WIN: ${Math.round(displayedWin)}`;
      }),
      this.core.on('bet:change', ({ lineBet, totalBet }) => {
        betLabel.textContent = `${lineBet}/line (${totalBet})`;
      }),
      this.core.on('autospin:change', ({ active, remaining }) => {
        autoBtn.textContent = active ? `STOP (${remaining})` : 'AUTO ×10';
        autoBtn.style.background = active ? '#dc2626' : '#1d4ed8';
      }),
      this.core.on('freespins:change', ({ active, remaining }) => {
        freeSpinsBadge.style.display = active || remaining > 0 ? 'flex' : 'none';
      }),
      this.core.on('bonus:start', () => {
        bonusButtons.forEach((btn, idx) => {
          btn.textContent = `CHARM #${idx + 1}`;
        });
        bonusModal.style.display = 'flex';
      })
    );
  }

  // ---- Scene Event Bindings ------------------------------------------------

  private bindSceneEvents(
    onSoundCue?: (cue: SlotEngineEvents['sound:cue']['cue']) => void
  ): void {
    this.unsubscribers.push(
      this.core.on('spin:start', () => {
        this.spinClock = 0;
        this.clearPaylineHighlight();
        this.reelColumns.forEach((col) => {
          col.bounceTween = null;
          col.root.transform.position.y = 0;
          col.stopped = false;
          col.settling = false;
          col.velocityPerFrame = 0;
        });
      }),
      this.core.on('reel:stop', ({ reelIndex, stops }) => {
        const col = this.reelColumns[reelIndex];
        if (!col) return;
        col.stopped = true;
        col.settling = true;
        col.velocityPerFrame = 0;

        const { rows } = this.config.grid;
        const poolCount = rows + 2;
        const strip = this.config.reelStrips[reelIndex];

        col.cells.forEach((cell, idx) => {
          cell.root.transform.position.y = ((poolCount - 1) / 2 - idx) * ROW_SPACING_Y;

          const visibleRow = idx - 1;
          const isVisible = visibleRow >= 0 && visibleRow < stops.length;
          cell.root.isActive = isVisible;

          if (isVisible) {
            cell.setSymbol(stops[visibleRow]);
          } else {
            cell.setSymbol(strip[Math.floor(Math.random() * strip.length)]);
          }
        });

        // Physical overshoot & spring-back bounce matching Babylon BackEase(1.8)
        col.root.transform.position.y = -0.28;
        col.bounceTween = {
          active: true,
          elapsed: 0,
          duration: 16 / 60, // ~0.267s
          fromY: -0.28,
          toY: 0,
          amplitude: 1.8,
          onComplete: () => {
            col.settling = false;
          },
        };
      }),
      this.core.on('payline:highlight', ({ win }) => {
        this.showPaylineHighlight(win);
      }),
      this.core.on('sound:cue', ({ cue }) => {
        if (cue === 'coinBurst') {
          this.spawnCoinBurst(30);
        }
        this.playCue(cue);
        onSoundCue?.(cue);
      })
    );
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;

    this.resizeObserver.disconnect();
    this.unsubscribers.forEach((off) => off());
    this.unsubscribers.length = 0;

    this.clearPaylineHighlight();
    this.reelColumns.forEach((col) => {
      col.cells.forEach((cell) => cell.dispose());
      col.root.destroy();
    });
    this.reelColumns.length = 0;

    this.ambientParticles.forEach((p) => {
      p.leftMat.destroy();
      p.rightMat.destroy();
      p.root.destroy();
    });
    this.ambientParticles.length = 0;

    this.soundBuffers = {};
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      void this.audioCtx.close();
    }
    this.audioCtx = null;
    this.masterGain = null;

    this.coinParticles.forEach((c) => c.entity.destroy());
    this.coinParticles.length = 0;
    this.coinMat.destroy();

    this.hudRoot.remove();
    this.cabinetRoot.destroy();
    this.rootEntity.destroy();
    this.engine.destroy();
  }
}
