import {
  Animation,
  AudioEngineV2,
  BackEase,
  Color3,
  Color4,
  CreateAudioEngineAsync,
  DirectionalLight,
  EasingFunction,
  Engine,
  FreeCamera,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  PointLight,
  Scene,
  StaticSound,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import {
  AdvancedDynamicTexture,
  Button,
  Control,
  Rectangle,
  StackPanel,
  TextBlock,
} from '@babylonjs/gui';
import { createSeededRng, SlotCoreEngine } from './slot-core';
import { createProceduralSymbol } from './babylon-symbols';
import type { LineWin, SlotEngineEvents, SlotMachineConfig, SymbolId } from './slot-types';

const REEL_SPACING_X = 1.6;
const ROW_SPACING_Y = 1.6;

function reelX(reel: number, totalReels: number): number {
  return (reel - (totalReels - 1) / 2) * REEL_SPACING_X;
}

function rowY(row: number, totalRows: number): number {
  return ((totalRows - 1) / 2 - row) * ROW_SPACING_Y;
}

export interface ProceduralSymbolHandle {
  root: TransformNode;
  setSymbol: (symbolId: SymbolId) => void;
  setHighlight: (highlighted: boolean) => void;
  setDimmed: (dimmed: boolean) => void;
  tick: (elapsedSeconds: number) => void;
  dispose: () => void;
}

interface ReelColumnVisual {
  root: TransformNode;
  offset: number;
  velocityPerFrame: number;
  stopped: boolean;
  settling: boolean;
  cells: ProceduralSymbolHandle[];
}

interface AmbientParticle {
  root: TransformNode;
  leftMat: StandardMaterial;
  rightMat: StandardMaterial;
  seed: number;
  age: number;
  lifetime: number;
}

interface CoinParticle {
  mesh: Mesh;
  velocity: Vector3;
  spinSpeed: Vector3;
  age: number;
  maxAge: number;
}

export interface BabylonSlotMachineOptions {
  canvas: HTMLCanvasElement;
  config: SlotMachineConfig;
  seed?: number;
  onSoundCue?: (cue: SlotEngineEvents['sound:cue']['cue']) => void;
}


export class BabylonSlotMachine {
  public readonly engine: Engine;
  public readonly scene: Scene;
  public readonly core: SlotCoreEngine;

  private readonly config: SlotMachineConfig;
  private readonly cabinetRoot: TransformNode;
  private readonly reelColumns: ReelColumnVisual[] = [];
  private readonly unsubscribers: (() => void)[] = [];

  private paylineRoot: TransformNode | null = null;
  private paylineMeshes: Mesh[] = [];
  private paylineMat: StandardMaterial | null = null;

  private sounds: Partial<Record<SlotEngineEvents['sound:cue']['cue'], StaticSound>> = {};
  private audioEngine: AudioEngineV2 | null = null;
  private audioCtx: AudioContext | null = null;
  private muted = false; 

  private ambientParticles: AmbientParticle[] = [];
  private coinParticles: CoinParticle[] = [];
  private coinMat: StandardMaterial;

  private guiTexture: AdvancedDynamicTexture;
  private spinClock = 0;
  private elapsedClock = 0;
  private resizeObserver: ResizeObserver;

  constructor(options: BabylonSlotMachineOptions) {
    const { canvas, config, seed, onSoundCue } = options;
    this.config = config;
    this.core = new SlotCoreEngine(
      config,
      seed !== undefined ? createSeededRng(seed) : Math.random
    );

    // 1. Babylon Engine & Right-Handed Scene
    this.engine = new Engine(
      canvas,
      true,
      { alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true },
      true
    );
    this.engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 2));

    void this.setupAudio();

    this.scene = new Scene(this.engine);
    this.scene.useRightHandedSystem = true;
    this.scene.clearColor = new Color4(0.06, 0.03, 0.14, 1);

    // 2. Camera & Lighting
    const camera = new FreeCamera('SlotCamera', new Vector3(0, 0.2, 9.5), this.scene);
    camera.fov = (45 * Math.PI) / 180;
    camera.setTarget(new Vector3(0, 0.2, 0));

    const hemi = new HemisphericLight('HemiLight', new Vector3(0, 1, 0), this.scene);
    hemi.intensity = 0.55;
    hemi.groundColor = new Color3(0.35, 0.35, 0.45);

    const keyLight = new DirectionalLight('KeyLight', new Vector3(-5, -8, -5).normalize(), this.scene);
    keyLight.position = new Vector3(5, 8, 5);
    keyLight.intensity = 1.35;

    const rimLight = new DirectionalLight('RimLight', new Vector3(5, -3, 4).normalize(), this.scene);
    rimLight.position = new Vector3(-5, 3, -4);
    rimLight.diffuse = Color3.FromHexString('#8ab4ff');
    rimLight.intensity = 0.55;

    const centerGlow = new PointLight('CenterGlow', new Vector3(0, 0.2, 4), this.scene);
    centerGlow.diffuse = Color3.FromHexString(config.theme.accentColor);
    centerGlow.intensity = 2.0;
    centerGlow.range = 18;

    // 3. Cabinet & Reels
    this.cabinetRoot = new TransformNode('CabinetRoot', this.scene);
    this.cabinetRoot.position.set(0, 0.2, 0);

    this.buildCabinetBacking();
    this.buildReels();

    // 4. Shared Coin Burst Material & Ambient Particles
    this.coinMat = new StandardMaterial('CoinBurstMat', this.scene);
    this.coinMat.diffuseColor = Color3.FromHexString('#fbbf24');
    this.coinMat.emissiveColor = Color3.FromHexString('#b45309').scale(0.5);

    if (config.theme.ambientParticles.enabled) {
      this.buildAmbientParticles();
    }

    // 5. Pure @babylonjs/gui HUD & Modals
    this.guiTexture = AdvancedDynamicTexture.CreateFullscreenUI('SlotHUD', true, this.scene);
    this.buildHudAndModals(onSoundCue);

    // 6. Wire Core Events to 3D Scene
    this.bindSceneEvents(onSoundCue);

    // 7. Render Loop & Resize Handling
    this.scene.onBeforeRenderObservable.add(() => {
      const dt = Math.min(this.engine.getDeltaTime() / 1000, 0.05);
      this.elapsedClock += dt;
      this.core.tick(dt);
      this.updateReels(dt);
      this.updateAmbientParticles(dt);
      this.updateCoinParticles(dt);
    });

    this.engine.runRenderLoop(() => {
      this.scene.render();
    });

    this.resizeObserver = new ResizeObserver(() => {
      this.engine.resize();
    });
    this.resizeObserver.observe(canvas);
  }


  private async setupAudio(): Promise<void> {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.audioCtx = new AudioCtx();

    // Pass our AudioContext into AudioEngineV2 & disable Babylon's default unmute button
    this.audioEngine = await CreateAudioEngineAsync({
      audioContext: this.audioCtx,
      disableDefaultUI: true,
    });
  }

  private async initSounds(): Promise<void> {
    if (!this.audioEngine) {
      await this.setupAudio();
    }
    if (!this.audioEngine) return;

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

    for (const [cue, url] of Object.entries(soundFiles)) {
      this.sounds[cue as SlotEngineEvents['sound:cue']['cue']] =
        await this.audioEngine.createSoundAsync(`Sound_${cue}`, url);
    }
  }

  private playCue(cue: SlotEngineEvents['sound:cue']['cue']): void {
    if (this.muted) return;
    const loadedSound = this.sounds[cue];
    if (loadedSound) {
      loadedSound.play();
    } else {
      this.playSynthCue(cue);
    }
  }

  private playSynthCue(cue: SlotEngineEvents['sound:cue']['cue']): void {
    if (!this.audioCtx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AudioCtx();
    }

    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }
    if (this.audioEngine) {
      void this.audioEngine.unlockAsync();
    }

    const ctx = this.audioCtx;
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
      gain.connect(ctx.destination);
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


  private buildCabinetBacking(): void {
    const { reels, rows } = this.config.grid;
    const width = reels * REEL_SPACING_X + 1.6;
    const height = rows * ROW_SPACING_Y + 1.4;
    const visibleHalfH = (rows * ROW_SPACING_Y) / 2; // 2.4 units

    const backPlate = MeshBuilder.CreateBox(
      'CabinetBack',
      { width, height, depth: 0.3 },
      this.scene
    );
    backPlate.position.set(0, 0, -1.05);
    backPlate.parent = this.cabinetRoot;

    const backMat = new StandardMaterial('CabinetBackMat', this.scene);
    backMat.diffuseColor = Color3.FromHexString(this.config.theme.cabinetColor);
    backMat.specularColor = new Color3(0.1, 0.1, 0.15);
    backPlate.material = backMat;

    // Top & bottom cabinet hoods that frame the 3-row window
    const hoodHeight = 0.9;
    const topHood = MeshBuilder.CreateBox(
      'CabinetHoodTop',
      { width: width + 0.3, height: hoodHeight, depth: 1.5 },
      this.scene
    );
    topHood.position.set(0, visibleHalfH + hoodHeight / 2 + 0.15, -0.25);
    topHood.material = backMat;
    topHood.parent = this.cabinetRoot;

    const botHood = MeshBuilder.CreateBox(
      'CabinetHoodBot',
      { width: width + 0.3, height: hoodHeight, depth: 1.5 },
      this.scene
    );
    botHood.position.set(0, -(visibleHalfH + hoodHeight / 2 + 0.15), -0.25);
    botHood.material = backMat;
    botHood.parent = this.cabinetRoot;

    // Gold outer trim strips along the window edges
    const trimMat = new StandardMaterial('CabinetTrimMat', this.scene);
    trimMat.diffuseColor = Color3.FromHexString(this.config.theme.accentColor);
    trimMat.emissiveColor = Color3.FromHexString(this.config.theme.accentColor).scale(0.25);

    const topBar = MeshBuilder.CreateBox(
      'TrimTop',
      { width: width + 0.35, height: 0.14, depth: 1.55 },
      this.scene
    );
    topBar.position.set(0, visibleHalfH + 0.15, -0.25);
    topBar.material = trimMat;
    topBar.parent = this.cabinetRoot;

    const botBar = MeshBuilder.CreateBox(
      'TrimBot',
      { width: width + 0.35, height: 0.14, depth: 1.55 },
      this.scene
    );
    botBar.position.set(0, -(visibleHalfH + 0.15), -0.25);
    botBar.material = trimMat;
    botBar.parent = this.cabinetRoot;
  }

  private buildReels(): void {
    const { reels, rows } = this.config.grid;
    const poolCount = rows + 2;

    for (let r = 0; r < reels; r++) {
      const x = reelX(r, reels);
      const colRoot = new TransformNode(`Reel_${r}`, this.scene);
      colRoot.parent = this.cabinetRoot;

      const colBar = MeshBuilder.CreateBox(
        `ReelBar_${r}`,
        { width: REEL_SPACING_X * 0.92, height: rows * ROW_SPACING_Y + 0.25, depth: 0.25 },
        this.scene
      );
      colBar.position.set(x, 0, -0.65);
      colBar.parent = colRoot;

      const barMat = new StandardMaterial(`ReelBarMat_${r}`, this.scene);
      barMat.diffuseColor = Color3.FromHexString('#1e293b');
      colBar.material = barMat;

      const strip = this.config.reelStrips[r];
      const cells: ProceduralSymbolHandle[] = [];
      for (let idx = 0; idx < poolCount; idx++) {
        const symId = strip[(idx + r * 3) % strip.length];
        const yPos = ((poolCount - 1) / 2 - idx) * ROW_SPACING_Y;
        const cell = createProceduralSymbol(
          `Symbol_${r}_${idx}`,
          symId,
          this.config.specialSymbols,
          new Vector3(x, yPos, 0),
          colRoot,
          this.scene
        );
        // Hide top & bottom buffer rows at rest so only the 3 visible rows show
        const isVisibleRow = idx >= 1 && idx <= rows;
        cell.root.setEnabled(isVisibleRow);
        cells.push(cell);
      }

      this.reelColumns.push({
        root: colRoot,
        offset: 0,
        velocityPerFrame: 0,
        stopped: true,
        settling: false,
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
    const halfSpan = (poolCount * ROW_SPACING_Y) / 2; // 4.0
    const fullSpan = poolCount * ROW_SPACING_Y;      // 8.0
    const visibleClipY = (rows * ROW_SPACING_Y) / 2 + 0.35; // 2.75

    this.reelColumns.forEach((col, reelIdx) => {
      if (!col.stopped) {
        const deltaY = col.velocityPerFrame * 60 * dt;
        const strip = this.config.reelStrips[reelIdx];

        col.cells.forEach((cell) => {
          cell.root.position.y += deltaY;

          if (cell.root.position.y <= -halfSpan) {
            cell.root.position.y += fullSpan;
            cell.setSymbol(strip[Math.floor(Math.random() * strip.length)]);
          } else if (cell.root.position.y > halfSpan) {
            cell.root.position.y -= fullSpan;
            cell.setSymbol(strip[Math.floor(Math.random() * strip.length)]);
          }

          // Only render symbols while they are inside the cabinet window
          cell.root.setEnabled(Math.abs(cell.root.position.y) <= visibleClipY);
        });
      }

      col.cells.forEach((cell) => cell.tick(this.elapsedClock));
    });
  }

  private showPaylineHighlight(win: LineWin): void {
    this.clearPaylineHighlight();
    const { reels, rows } = this.config.grid;

    // Highlight winning symbols and dim others

    this.reelColumns.forEach((col, rIdx) => {
      const winRow = win.rows[rIdx];
      col.cells.forEach((cell, cellIdx) => {
        const logicalRow = cellIdx - 1; // cells start at row -1
        const isWinningCell = logicalRow === winRow && rIdx < win.count;
        cell.setHighlight(isWinningCell);
        cell.setDimmed(!isWinningCell);
      });
    });

    // Build 3D glowing beam across winning cells
    this.paylineRoot = new TransformNode('PaylineBeamRoot', this.scene);
    this.paylineRoot.parent = this.cabinetRoot;

    this.paylineMat = new StandardMaterial('PaylineBeamMat', this.scene);
    this.paylineMat.emissiveColor = Color3.FromHexString(this.config.theme.paylineColor);
    this.paylineMat.disableLighting = true;
    this.paylineMat.alpha = 0.92;

    for (let r = 0; r < reels - 1; r++) {
      const x1 = reelX(r, reels);
      const y1 = rowY(win.rows[r], rows);
      const x2 = reelX(r + 1, reels);
      const y2 = rowY(win.rows[r + 1], rows);
      const len = Math.hypot(x2 - x1, y2 - y1);

      const seg = MeshBuilder.CreatePlane(`PaylineSeg_${r}`, { width: len, height: 0.1 }, this.scene);
      seg.position.set((x1 + x2) / 2, (y1 + y2) / 2, 0.85);
      seg.rotation.z = Math.atan2(y2 - y1, x2 - x1);
      seg.material = this.paylineMat;
      seg.parent = this.paylineRoot;
      this.paylineMeshes.push(seg);
    }
  }

  private clearPaylineHighlight(): void {
    this.reelColumns.forEach((col) => {
      col.cells.forEach((cell) => {
        cell.setHighlight(false);
        cell.setDimmed(false);
      });
    });

    this.paylineMeshes.forEach((m) => m.dispose());
    this.paylineMeshes = Array.of();
    this.paylineMat?.dispose();
    this.paylineMat = null;
    this.paylineRoot?.dispose();
    this.paylineRoot = null;
  }

  // ---- Ambient Particles & Coin Bursts -------------------------------------

  private buildAmbientParticles(): void {
    const { count, colors } = this.config.theme.ambientParticles;
    const palette = colors.length > 0 ? colors : Array.of('#c084fc', '#fde047');

    for (let i = 0; i < count; i++) {
      const root = new TransformNode(`AmbientParticle_${i}`, this.scene);
      const c0 = palette[i % palette.length];
      const c1 = palette[(i + 1) % palette.length];

      const leftMat = new StandardMaterial(`AmbWingLMat_${i}`, this.scene);
      leftMat.emissiveColor = Color3.FromHexString(c0);
      leftMat.disableLighting = true;
      leftMat.backFaceCulling = false;
      leftMat.alpha = 0.8;

      const rightMat = new StandardMaterial(`AmbWingRMat_${i}`, this.scene);
      rightMat.emissiveColor = Color3.FromHexString(c1);
      rightMat.disableLighting = true;
      rightMat.backFaceCulling = false;
      rightMat.alpha = 0.8;

      const wingL = MeshBuilder.CreatePlane(`AmbWingL_${i}`, { width: 0.16, height: 0.26 }, this.scene);
      wingL.rotation.z = 0.55;
      wingL.material = leftMat;
      wingL.parent = root;

      const wingR = MeshBuilder.CreatePlane(`AmbWingR_${i}`, { width: 0.16, height: 0.26 }, this.scene);
      wingR.rotation.z = -0.55;
      wingR.material = rightMat;
      wingR.parent = root;

      this.ambientParticles.push({
        root,
        leftMat,
        rightMat,
        seed: i * 1.43 + Math.random(),
        age: Math.random() * 4,
        lifetime: 6 + Math.random() * 6,
      });
    }
  }

  private updateAmbientParticles(dt: number): void {
    const t = this.elapsedClock;
    this.ambientParticles.forEach((p, i) => { // <-- Add index 'i' for unique animation names
      p.age += dt;
      if (p.age >= p.lifetime) {
        p.age = 0;
        p.lifetime = 6 + Math.random() * 6;

        const fps = 60;
        const totalFrames = Math.round(0.45 * fps); // 27 frames (~0.45s)

        Animation.CreateAndStartAnimation(
          `ambFadeL_${i}`,
          p.leftMat,
          'alpha',
          fps,
          totalFrames,
          0,
          0.8,
          Animation.ANIMATIONLOOPMODE_CONSTANT
        );

        Animation.CreateAndStartAnimation(
          `ambFadeR_${i}`,
          p.rightMat,
          'alpha',
          fps,
          totalFrames,
          0,
          0.8,
          Animation.ANIMATIONLOOPMODE_CONSTANT
        );
      }
      p.root.position.x = Math.sin(t * 0.65 + p.seed * 2.1) * 4.6;
      p.root.position.y = Math.sin(t * 1.3 + p.seed) * 0.45 + Math.cos(t * 0.35 + p.seed) * 1.8;
      p.root.position.z = Math.cos(t * 0.5 + p.seed * 1.7) * 1.2 + 0.5;
      p.root.rotation.y = Math.cos(t * 0.65 + p.seed * 2.1) > 0 ? 0.35 : -0.35;
      p.root.scaling.x = 0.55 + Math.abs(Math.sin(t * 5.0 + p.seed * 3)) * 0.45;
    });
  }

  private spawnCoinBurst(count = 28): void {
    for (let i = 0; i < count; i++) {
      const coin = MeshBuilder.CreateCylinder(
        `Coin_${Date.now()}_${i}`,
        { diameter: 0.36, height: 0.07, tessellation: 16 },
        this.scene
      );
      coin.position.set((Math.random() - 0.5) * 2.5, -0.5, 1.5);
      coin.material = this.coinMat;

      this.coinParticles.push({
        mesh: coin,
        velocity: new Vector3(
          (Math.random() - 0.5) * 6.5,
          4.5 + Math.random() * 4.5,
          (Math.random() - 0.2) * 2.5
        ),
        spinSpeed: new Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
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
        c.mesh.dispose();
        this.coinParticles.splice(i, 1);
        continue;
      }
      c.velocity.y -= 11.5 * dt; // gravity
      c.mesh.position.addInPlace(c.velocity.scale(dt));
      c.mesh.rotation.x += c.spinSpeed.x * dt;
      c.mesh.rotation.y += c.spinSpeed.y * dt;
      c.mesh.rotation.z += c.spinSpeed.z * dt;
    }
  }
// babylon-slot-machine.ts - Part 2 (GUI HUD, Modals, Event Bindings & Dispose)

  private buildHudAndModals(
    onSoundCue?: (cue: SlotEngineEvents['sound:cue']['cue']) => void
  ): void {
    const ui = this.guiTexture;

    // ---- Top Bar: Title, Phase Status & Free Spins Badge ------------------
    const topLeft = new Rectangle('TopLeftHud');
    topLeft.width = '340px';
    topLeft.height = '54px';
    topLeft.cornerRadius = 12;
    topLeft.color = this.config.theme.accentColor;
    topLeft.thickness = 1;
    topLeft.background = 'rgba(15, 23, 42, 0.8)';
    topLeft.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    topLeft.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    topLeft.left = '16px';
    topLeft.top = '16px';
    ui.addControl(topLeft);

    const titleText = new TextBlock('TitleText', `${this.config.name}  •  Ready`);
    titleText.color = '#f8fafc';
    titleText.fontSize = 16;
    titleText.fontWeight = 'bold';
    topLeft.addControl(titleText);

    const freeSpinsBadge = new Rectangle('FreeSpinsBadge');
    freeSpinsBadge.width = '200px';
    freeSpinsBadge.height = '44px';
    freeSpinsBadge.cornerRadius = 22;
    freeSpinsBadge.color = '#fbbf24';
    freeSpinsBadge.thickness = 2;
    freeSpinsBadge.background = 'rgba(124, 58, 237, 0.9)';
    freeSpinsBadge.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
    freeSpinsBadge.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    freeSpinsBadge.top = '18px';
    freeSpinsBadge.isVisible = false;
    ui.addControl(freeSpinsBadge);

    const freeSpinsText = new TextBlock('FreeSpinsText', 'FREE SPINS: 0');
    freeSpinsText.color = '#fde047';
    freeSpinsText.fontSize = 15;
    freeSpinsText.fontWeight = 'bold';
    freeSpinsBadge.addControl(freeSpinsText);

    // ---- Top Right: Balance & Win Readouts --------------------------------
    const topRight = new Rectangle('TopRightHud');
    topRight.width = '290px';
    topRight.height = '54px';
    topRight.cornerRadius = 12;
    topRight.color = this.config.theme.accentColor;
    topRight.thickness = 1;
    topRight.background = 'rgba(15, 23, 42, 0.8)';
    topRight.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
    topRight.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    topRight.left = '-16px';
    topRight.top = '16px';
    ui.addControl(topRight);

    const balanceText = new TextBlock(
      'BalanceText',
      `BAL: ${this.core.getDisplayedBalance()}   |   WIN: 0`
    );
    balanceText.color = '#fde047';
    balanceText.fontSize = 15;
    balanceText.fontWeight = 'bold';
    topRight.addControl(balanceText);

    // ---- Mute Toggle Button (to the left of TopRightHud) ------------------
    const muteBtn = Button.CreateSimpleButton('MuteBtn', 'SOUND: ON');
    muteBtn.width = '88px';
    muteBtn.height = '54px';
    muteBtn.cornerRadius = 12;
    muteBtn.color = '#f8fafc';
    muteBtn.thickness = 1;
    muteBtn.background = 'rgba(15, 23, 42, 0.8)';
    muteBtn.fontSize = 13;
    muteBtn.fontWeight = 'bold';
    muteBtn.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
    muteBtn.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    muteBtn.left = '-316px'; // 16px margin + 290px TopRightHud + 10px gap
    muteBtn.top = '16px';
    ui.addControl(muteBtn);

    muteBtn.onPointerUpObservable.add(() => {
      this.muted = !this.muted;
      if (this.audioEngine) {
        this.audioEngine.volume = this.muted ? 0 : 1;
      }
      muteBtn.textBlock!.text = this.muted ? 'SOUND: OFF' : 'SOUND: ON';
      muteBtn.color = this.muted ? '#94a3b8' : '#f8fafc';
      muteBtn.background = this.muted ? 'rgba(30, 41, 59, 0.65)' : 'rgba(15, 23, 42, 0.8)';

      if (!this.muted) {
        this.playCue('click');
        onSoundCue?.('click');
      }
    });

    // ---- Bottom Control Bar -----------------------------------------------
    const bottomBar = new Rectangle('BottomControls');
    bottomBar.width = '780px';
    bottomBar.height = '66px';
    bottomBar.cornerRadius = 16;
    bottomBar.color = '#334155';
    bottomBar.thickness = 1;
    bottomBar.background = 'rgba(15, 23, 42, 0.88)';
    bottomBar.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
    bottomBar.verticalAlignment = Control.VERTICAL_ALIGNMENT_BOTTOM;
    bottomBar.top = '-16px';
    ui.addControl(bottomBar);

    const barStack = new StackPanel('BottomStack');
    barStack.isVertical = false;
    barStack.spacing = 10;
    bottomBar.addControl(barStack);

    const makeBtn = (name: string, label: string, width: string, bg: string) => {
      const btn = Button.CreateSimpleButton(name, label);
      btn.width = width;
      btn.height = '44px';
      btn.color = '#ffffff';
      btn.background = bg;
      btn.cornerRadius = 10;
      btn.thickness = 0;
      btn.fontSize = 14;
      btn.fontWeight = 'bold';
      return btn;
    };

    const paytableBtn = makeBtn('PaytableBtn', 'PAYS', '78px', '#334155');
    const decBetBtn = makeBtn('DecBetBtn', '−', '44px', '#334155');
    const betLabel = new TextBlock(
      'BetLabel',
      `${this.core.getLineBet()}/line (${this.core.getTotalBet()})`
    );
    betLabel.width = '155px';
    betLabel.height = '44px';
    betLabel.color = '#e2e8f0';
    betLabel.fontSize = 14;
    betLabel.fontWeight = 'bold';

    const incBetBtn = makeBtn('IncBetBtn', '+', '44px', '#334155');
    const maxBetBtn = makeBtn('MaxBetBtn', 'MAX', '68px', '#475569');
    const spinBtn = makeBtn('SpinBtn', 'SPIN', '130px', this.config.theme.primaryColor);
    const autoBtn = makeBtn('AutoBtn', 'AUTO ×10', '110px', '#1d4ed8');

    barStack.addControl(paytableBtn);
    barStack.addControl(decBetBtn);
    barStack.addControl(betLabel);
    barStack.addControl(incBetBtn);
    barStack.addControl(maxBetBtn);
    barStack.addControl(spinBtn);
    barStack.addControl(autoBtn);

    // ---- 3-Page Paytable Modal --------------------------------------------
    const paytableModal = new Rectangle('PaytableModal');
    paytableModal.width = '540px';
    paytableModal.height = '420px';
    paytableModal.cornerRadius = 18;
    paytableModal.color = this.config.theme.accentColor;
    paytableModal.thickness = 2;
    paytableModal.background = 'rgba(15, 23, 42, 0.96)';
    paytableModal.isVisible = false;
    ui.addControl(paytableModal);

    let payPage = 1;
    const payHeader = new TextBlock('PayHeader', 'PAYTABLE — PAGE 1 / 3');
    payHeader.color = '#fbbf24';
    payHeader.fontSize = 18;
    payHeader.fontWeight = 'bold';
    payHeader.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    payHeader.height = '50px';
    paytableModal.addControl(payHeader);

    const payBody = new TextBlock('PayBody', '');
    payBody.color = '#e2e8f0';
    payBody.fontSize = 14;
    payBody.lineSpacing = '6px';
    paytableModal.addControl(payBody);

    const renderPayPage = (page: number) => {
      payPage = page;
      payHeader.text = `PAYTABLE — PAGE ${page} / 3`;
      if (page === 1) {
        payBody.text =
          'HIGH SYMBOLS (Line Bet Multipliers)\n\n' +
          'Pot of Gold:   2x = 3   |   3x = 40   |   4x = 225   |   5x = 1200\n' +
          'Lucky Seven:   2x = 2   |   3x = 30   |   4x = 150   |   5x = 500\n' +
          'Unicorn:       2x = 2   |   3x = 25   |   4x = 100   |   5x = 300\n' +
          'Horseshoe:     3x = 20  |   4x = 80   |   5x = 200';
      } else if (page === 2) {
        payBody.text =
          'CHARM SYMBOLS (Line Bet Multipliers)\n\n' +
          'Lucky Penny:   3x = 20  |   4x = 75   |   5x = 200\n' +
          'Shooting Star: 3x = 15  |   4x = 50   |   5x = 100\n' +
          'Golden Key:    3x = 15  |   4x = 50   |   5x = 100\n' +
          'Top Hat:       3x = 10  |   4x = 25   |   5x = 50';
      } else {
        payBody.text =
          'SPECIAL SYMBOLS & FEATURES\n\n' +
          'Four-Leaf Clover (Wild): Substitutes for any standard symbol.\n' +
          'Golden Acorn (Scatter): 3+ anywhere awards 10 Free Spins.\n' +
          'Mystery Box (Bonus): 3 on an active payline triggers Pick-a-Box.\n' +
          `Active Paylines: ${this.config.paylines.length} fixed lines.`;
      }
    };
    renderPayPage(1);

    const payNav = new StackPanel('PayNav');
    payNav.isVertical = false;
    payNav.spacing = 14;
    payNav.height = '54px';
    payNav.verticalAlignment = Control.VERTICAL_ALIGNMENT_BOTTOM;
    payNav.top = '-12px';
    paytableModal.addControl(payNav);

    const prevPageBtn = makeBtn('PrevPayBtn', '◀ PREV', '110px', '#334155');
    const closePayBtn = makeBtn('ClosePayBtn', 'CLOSE', '110px', '#dc2626');
    const nextPageBtn = makeBtn('NextPayBtn', 'NEXT ▶', '110px', '#334155');
    payNav.addControl(prevPageBtn);
    payNav.addControl(closePayBtn);
    payNav.addControl(nextPageBtn);

    // ---- Bonus Pick-a-Box Modal -------------------------------------------
    const bonusModal = new Rectangle('BonusModal');
    bonusModal.width = '480px';
    bonusModal.height = '280px';
    bonusModal.cornerRadius = 18;
    bonusModal.color = '#34d399';
    bonusModal.thickness = 2;
    bonusModal.background = 'rgba(6, 78, 59, 0.95)';
    bonusModal.isVisible = false;
    ui.addControl(bonusModal);

    const bonusTitle = new TextBlock('BonusTitle', 'BONUS GAME! PICK A MYSTERY CHARM');
    bonusTitle.color = '#fde047';
    bonusTitle.fontSize = 18;
    bonusTitle.fontWeight = 'bold';
    bonusTitle.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    bonusTitle.height = '60px';
    bonusModal.addControl(bonusTitle);

    const bonusBoxRow = new StackPanel('BonusBoxRow');
    bonusBoxRow.isVertical = false;
    bonusBoxRow.spacing = 18;
    bonusModal.addControl(bonusBoxRow);

    const bonusButtons: Button[] = [];
    for (let b = 0; b < this.config.bonusGame.pickCount; b++) {
      const boxBtn = makeBtn(`BonusBox_${b}`, `CHARM #${b + 1}`, '125px', '#059669');
      boxBtn.height = '90px';
      boxBtn.onPointerUpObservable.add(() => {
        const won = this.core.pickBonusBox(b);
        if (won !== null) {
          boxBtn.textBlock!.text = `+${won}!`;
          setTimeout(() => {
            bonusModal.isVisible = false;
          }, 900);
        }
      });
      bonusButtons.push(boxBtn);
      bonusBoxRow.addControl(boxBtn);
    }

    // ---- Button Click Wiring ----------------------------------------------
    decBetBtn.onPointerUpObservable.add(() => this.core.changeBetStep(-1));
    incBetBtn.onPointerUpObservable.add(() => this.core.changeBetStep(1));
    maxBetBtn.onPointerUpObservable.add(() => this.core.setMaxBet());

    spinBtn.onPointerUpObservable.add(() => {
      if (this.core.isSpinning()) {
        this.core.slamStop();
      } else {
        this.core.spin();
      }
    });

    autoBtn.onPointerUpObservable.add(() => {
      const { active } = this.core.getAutoSpinState();
      if (active) {
        this.core.stopAutoSpin();
      } else {
        this.core.startAutoSpin(this.config.bets.autoSpinOptions[0] ?? 10);
      }
    });

    paytableBtn.onPointerUpObservable.add(() => {
      this.playCue('click');
      onSoundCue?.('click');
      renderPayPage(1);
      paytableModal.isVisible = true;
    });

    prevPageBtn.onPointerUpObservable.add(() => {
      this.playCue('click');
      onSoundCue?.('click');
      renderPayPage(payPage === 1 ? 3 : payPage - 1);
    });
    nextPageBtn.onPointerUpObservable.add(() => {
      this.playCue('click');
      onSoundCue?.('click');
      renderPayPage(payPage === 3 ? 1 : payPage + 1);
    });
    closePayBtn.onPointerUpObservable.add(() => {
      this.playCue('click');
      onSoundCue?.('click');
      paytableModal.isVisible = false;
    });

    // ---- Core Engine -> GUI Sync ------------------------------------------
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
        titleText.text = `${this.config.name}  •  ${labels[to] ?? to}`;
        spinBtn.textBlock!.text = this.core.isSpinning() ? 'STOP' : 'SPIN';
      }),
      this.core.on('balance:update', ({ displayedBalance }) => {
        balanceText.text = `BAL: ${Math.round(displayedBalance)}   |   WIN: ${Math.round(
          this.core.getDisplayedWin()
        )}`;
      }),
      this.core.on('win:update', ({ displayedWin }) => {
        balanceText.text = `BAL: ${Math.round(
          this.core.getDisplayedBalance()
        )}   |   WIN: ${Math.round(displayedWin)}`;
      }),
      this.core.on('bet:change', ({ lineBet, totalBet }) => {
        betLabel.text = `${lineBet}/line (${totalBet})`;
      }),
      this.core.on('autospin:change', ({ active, remaining }) => {
        autoBtn.textBlock!.text = active ? `STOP (${remaining})` : 'AUTO ×10';
        autoBtn.background = active ? '#dc2626' : '#1d4ed8';
      }),
      this.core.on('freespins:change', ({ active, remaining }) => {
        freeSpinsBadge.isVisible = active || remaining > 0;
        freeSpinsText.text = `FREE SPINS: ${remaining}`;
      }),
      this.core.on('bonus:start', () => {
        bonusButtons.forEach((btn, idx) => {
          btn.textBlock!.text = `CHARM #${idx + 1}`;
        });
        bonusModal.isVisible = true;
      })
    );
  }

  private bindSceneEvents(
    onSoundCue?: (cue: SlotEngineEvents['sound:cue']['cue']) => void
  ): void {
    this.unsubscribers.push(
      this.core.on('spin:start', () => {
        this.spinClock = 0;
        this.clearPaylineHighlight();
        this.reelColumns.forEach((col) => {
          this.scene.stopAnimation(col.root); // Stop any leftover bounce
          col.root.position.y = 0;            // Reset reel root to rest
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
          cell.root.position.y = ((poolCount - 1) / 2 - idx) * ROW_SPACING_Y;

          const visibleRow = idx - 1;
          const isVisible = visibleRow >= 0 && visibleRow < stops.length;
          cell.root.setEnabled(isVisible);

          if (isVisible) {
            cell.setSymbol(stops[visibleRow]);
          } else {
            cell.setSymbol(strip[Math.floor(Math.random() * strip.length)]);
          }
        });

        // Physical overshoot & spring-back bounce using Babylon's BackEase
        const ease = new BackEase(1.8); // Higher = deeper overshoot bounce
        ease.setEasingMode(EasingFunction.EASINGMODE_EASEOUT);

        Animation.CreateAndStartAnimation(
          `ReelBounce_${reelIndex}`,
          col.root,
          'position.y',
          60,
          16,     // ~0.26s snappy bounce duration
          -0.28,  // Start slightly overshot downward (in world units)
          0,      // Settle cleanly at 0
          Animation.ANIMATIONLOOPMODE_CONSTANT,
          ease,
          () => {
            col.settling = false;
          }
        );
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
    this.resizeObserver.disconnect();
    this.unsubscribers.forEach((off) => off());
    this.unsubscribers.length = 0;

    this.clearPaylineHighlight();
    this.reelColumns.forEach((col) => {
      col.cells.forEach((cell) => cell.dispose());
      col.root.dispose();
    });
    this.reelColumns.length = 0;

    this.ambientParticles.forEach((p) => {
      p.leftMat.dispose();
      p.rightMat.dispose();
      p.root.dispose();
    });
    this.ambientParticles.length = 0;

    Object.values(this.sounds).forEach((sound) => sound?.dispose());
    this.sounds = {};

    this.audioEngine?.dispose();
    this.audioEngine = null;

    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      void this.audioCtx.close();
    }
    this.audioCtx = null;

    this.coinParticles.forEach((c) => c.mesh.dispose());
    this.coinParticles.length = 0;
    this.coinMat.dispose();

    this.guiTexture.dispose();
    this.cabinetRoot.dispose();
    this.scene.dispose();
    this.engine.dispose();
  }
}