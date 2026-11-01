/**
 * SlotEngine — explicit finite state machine replacing the legacy frame-counter
 * orchestration spread across `doSpin.update` (magic numbers 200/220/240/260/280)
 * and `slotMachineLogic.update` (WIND UP / SPINNING states, anim_delay counters).
 *
 * Time-driven (call `tick(dt)` once per rendered frame with delta seconds),
 * engine-agnostic, and emits typed events on a tiny internal emitter — the
 * decoupled analogue of the PlayCanvas `app.fire/on` bus. Presentation layers
 * (R3F on web, RN on mobile) subscribe to these events; they never poll state.
 */
import { SlotGameConfig, SpinResult } from './types';
import { Rng, mathRandom } from './rng';
import { spinOnce } from './evaluate';
import { BalanceState, BetState, WinState, AutoPlayController } from './managers';

export type EngineState =
  | 'IDLE'
  | 'WIND_UP'
  | 'SPINNING'
  | 'REEL_STOP'
  | 'SETTLE'
  | 'PAYLINE_ANIM'
  | 'WIN_PRESENTATION'
  | 'FREE_SPINS_AWARD'
  | 'BONUS_GAME'
  | 'COOLDOWN';

export type SpinPhase = 'windUp' | 'forward' | 'reverse';

export interface EngineEvents {
  'state.changed': (from: EngineState, to: EngineState) => void;
  /**
   * Legacy reel-physics phase changes (SlotMachineLogic.update):
   * WIND UP ramps velocity forward (+0.005/frame up to +0.5), then the
   * SPINNING state decrements by 0.008/frame crossing into reverse drift
   * (-0.5 max). Presentation layers use this to pick their scroll direction.
   */
  'spin.phase': (phase: SpinPhase) => void;
  'spin.started': (totalBet: number) => void;
  'result.received': (result: SpinResult) => void;
  'reel.stopped': (reel: number) => void; // 0-based reel index
  'win.calculated': (totalWin: number) => void;
  'payline.highlight': (paylineIndex: number) => void; // index into result.lineWins
  'presentation.finished': () => void;
  'feature.freeSpinsAwarded': (count: number) => void;
  'feature.bonusGameStarted': (payline: number) => void;
  'balance.changed': (balance: number) => void;
  'bet.changed': (lineBet: number, totalBet: number) => void;
  'autoplay.tick': (remaining: number) => void;
  'spin.rejected.insufficientFunds': () => void;
}

type Listener<K extends keyof EngineEvents> = EngineEvents[K];

export interface SlotEngineOptions {
  config: SlotGameConfig;
  rng?: Rng;
  /** Provide externally-resolved results (server-authoritative mode). */
  resolve?: (config: SlotGameConfig, lineBet: number) => SpinResult;
}

export class SlotEngine {
  readonly config: SlotGameConfig;
  readonly balance: BalanceState;
  readonly bet: BetState;
  readonly win: WinState;
  readonly autoplay: AutoPlayController;

  state: EngineState = 'IDLE';
  lastResult: SpinResult | null = null;

  private rng: Rng;
  private resolve: (config: SlotGameConfig, lineBet: number) => SpinResult;
  private timers = new Map<string, number>();
  private listeners = new Map<keyof EngineEvents, Function[]>();
  private reelStopCountdown = 0;
  private nextReelToStop = 0;
  private paylineCursor = 0;
  private spinPhase: SpinPhase = 'windUp';
  /** Seconds elapsed since the current spin began (drives phase crossings). */
  private spinClock = 0;

  constructor(opts: SlotEngineOptions) {
    this.config = opts.config;
    this.rng = opts.rng ?? mathRandom();
    this.resolve = opts.resolve ?? ((c, lineBet) => spinOnce(c, lineBet, this.rng));
    this.balance = new BalanceState(opts.config.startingBalance);
    this.bet = new BetState(opts.config.bets, opts.config.defaultBetIndex, opts.config.linesCount);
    this.win = new WinState();
    this.autoplay = new AutoPlayController(opts.config.motion.autoSpinDelaySeconds);
  }

  // ---------------------------------------------------------------- events
  on<K extends keyof EngineEvents>(event: K, cb: Listener<K>): () => void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }
    this.listeners.get(event)!.push(cb);
    
    return () => this.off(event, cb);
  }

  off<K extends keyof EngineEvents>(event: K, cb: Listener<K>): void {
    const arr = this.listeners.get(event);
    if (arr) {
      const i = arr.indexOf(cb);
      if (i >= 0) arr.splice(i, 1);
    }
  }

  private emit<K extends keyof EngineEvents>(event: K, ...args: Parameters<Listener<K>>): void {
    const arr = this.listeners.get(event);
    if (arr) {
      for (const cb of arr.slice()) {
        cb(...args);
      }
    }
  }
  private setState(next: EngineState): void {
    if (next === this.state) return;
    const prev = this.state;
    this.state = next;
    this.emit('state.changed', prev, next);
  }

  private setSpinPhase(phase: SpinPhase): void {
    if (phase === this.spinPhase) return;
    this.spinPhase = phase;
    this.emit('spin.phase', phase);
  }

  /** Current legacy-equivalent reel physics phase (read-only accessor). */
  get currentSpinPhase(): SpinPhase {
    return this.spinPhase;
  }

  /**
   * Exact per-frame velocity of the legacy model at `secondsSinceSpinStart`,
   * in world units per second (multiply by 60 for units/frame). Presentation
   * layers that prefer polling over events can use this directly:
   *
   *   WIND UP : v += incrementUpPerFrame each frame until maxSpeed (10 frames)
   *   SPINNING: v -= incrementDownPerFrame each frame until -maxSpeed
   */
  reelVelocityAt(secondsSinceSpinStart: number): number {
    const fps = 60;
    const p = this.config.motion.reelPhysics;
    const frames = secondsSinceSpinStart * fps;
    let v = 0;
    const windUp = Math.min(frames, p.windUpFrames);
    v = Math.min(p.maxSpeedUnitsPerFrame, windUp * p.incrementUpPerFrame);
    if (frames > p.windUpFrames) {
      v = Math.max(-p.maxSpeedUnitsPerFrame, v - (frames - p.windUpFrames) * p.incrementDownPerFrame);
    }
    return v * fps;
  }

  /**
   * Legacy `checkForPayouts` resets `bonus_game_earned` at the start of every
   * new spin (script line ~2153). Free spins that trigger while a bonus is
   * pending are banked and awarded once the bonus pick-game completes.
   */
  private pendingFreeSpins = 0;

  private setTimer(name: string, seconds: number): void {
    this.timers.set(name, seconds);
  }

  /** Decrement named timer; fires callback when it crosses zero (once). */
  private runTimer(name: string, dt: number, onDone: () => void): boolean {
    const t = this.timers.get(name);
    if (t === undefined) return false;
    const nt = t - dt;
    if (nt <= 0) {
      this.timers.delete(name);
      onDone();
      return true;
    }
    this.timers.set(name, nt);
    return false;
  }

  // ---------------------------------------------------------------- commands
  /** Player pressed SPIN (or auto/free-spins queued one). */
  spin(): boolean {
    if (this.state !== 'IDLE' && !this.isFreeSpinState()) {
      return false; // already spinning
    }
    const isFree = this.isFreeSpinState();
    if (!isFree && !this.balance.debit(this.bet.totalBet)) {
      this.emit('spin.rejected.insufficientFunds');
      this.autoplay.stop();
      return false;
    }
    if (isFree) {
      this.freeSpinsLeft--;
    }
    this.emit('balance.changed', this.balance.balance);

    this.lastResult = this.resolve(this.config, this.bet.lineBet);
    this.emit('result.received', this.lastResult);
    this.emit('spin.started', this.bet.totalBet);

    this.nextReelToStop = 0;
    this.reelStopCountdown = this.config.motion.windUpSeconds;
    this.spinClock = 0;
    this.setSpinPhase('windUp');
    this.setState('WIND_UP');
    return true;
  }

  startAutoSpin(count: number): void {
    this.autoplay.start(count);
    this.emit('autoplay.tick', this.autoplay.remaining);
    if (this.state === 'IDLE') this.spin();
  }

  stopAutoSpin(): void {
    this.autoplay.stop();
    this.emit('autoplay.tick', 0);
  }

  changeBet(delta: 1 | -1): void {
    if (!this.canAdjustBet()) return;
    if (delta > 0) this.bet.increase();
    else this.bet.decrease();
    this.emit('bet.changed', this.bet.lineBet, this.bet.totalBet);
  }

  setMaxBet(): void {
    if (!this.canAdjustBet()) return;
    this.bet.max();
    this.emit('bet.changed', this.bet.lineBet, this.bet.totalBet);
  }

  /** Resolve the bonus pick-game (presentation collects the player's pick). */
  completeBonusGame(prizeMultiplier: number): void {
    if (this.state !== 'BONUS_GAME') return;
    const amount = Math.round(this.bet.totalBet * prizeMultiplier);
    this.balance.credit(amount);
    this.emit('balance.changed', this.balance.balance);
    this.win.setWin(amount, 'big');
    // Release any free spins banked during the bonus-triggering spin.
    if (this.pendingFreeSpins > 0) {
      this.freeSpinsLeft += this.pendingFreeSpins;
      this.pendingFreeSpins = 0;
      this.emit('feature.freeSpinsAwarded', this.freeSpinsLeft);
    }
    this.beginPresentationOrFinish();
  }

  // ---------------------------------------------------------------- ticking
  /** Drive the FSM + display animations. Call once per frame with delta seconds. */
  tick(dt: number): void {
    this.balance.tick(dt);
    this.win.tick(dt);

    switch (this.state) {
      case 'IDLE': {
        if (this.autoplay.tick(dt)) this.spin();
        break;
      }
      case 'WIND_UP': {
        this.reelStopCountdown -= dt;
        if (this.reelStopCountdown <= 0) {
          this.setState('SPINNING');
          this.scheduleNextReelStop();
        }
        break;
      }
      case 'SPINNING': {
        // Legacy physics timeline (frames @60fps, measured from spin start):
        //   frame 10  : WIND UP -> SPINNING (velocity capped at +0.5/frame)
        //   frame 72.5: velocity crosses zero (0.5 / 0.008 = 62.5 frames of
        //               decrement starting from wind-up frame 10)
        //   frame 135 : velocity reaches -0.5 (pure reverse drift)
        // The engine emits 'spin.phase' at each crossing so the presentation
        // layer can replicate the exact reel motion of the original game.
        this.spinClock += dt;
        const framesPerSecond = 60;
        const p = this.config.motion.reelPhysics;
        const windUpEndSec = p.windUpFrames / framesPerSecond; // legacy state flip @ frame 10
        const zeroCrossSec =
          windUpEndSec + p.maxSpeedUnitsPerFrame / p.incrementDownPerFrame / framesPerSecond;
        const fullReverseSec =
          zeroCrossSec + p.maxSpeedUnitsPerFrame / p.incrementDownPerFrame / framesPerSecond;
        if (this.spinPhase === 'windUp' && this.spinClock >= windUpEndSec) {
          this.setSpinPhase('forward');
        }
        if (this.spinPhase === 'forward' && this.spinClock >= zeroCrossSec) {
          this.setSpinPhase('reverse');
        }
        void fullReverseSec; // presentation may read via helper below if desired
        if (this.runTimer('reelStop', dt, () => this.stopCurrentReel())) {
          /* handled inside */
        }
        break;
      }
      case 'REEL_STOP': {
        // brief pause between reels (legacy: 20-frame gaps)
        if (this.runTimer('reelGap', dt, () => {
          this.setState('SPINNING');
          this.scheduleNextReelStop();
        })) {
          /* done */
        }
        break;
      }
      case 'SETTLE': {
        if (this.runTimer('settle', dt, () => this.afterAllReelsStopped())) {
          /* done */
        }
        break;
      }
      case 'PAYLINE_ANIM': {
        if (this.runTimer('payline', dt, () => this.advancePayline())) {
          /* done */
        }
        break;
      }
      case 'WIN_PRESENTATION': {
        if (this.runTimer('present', dt, () => this.finishSpin())) {
          /* done */
        }
        break;
      }
      case 'FREE_SPINS_AWARD': {
        if (this.runTimer('award', dt, () => this.beginNextFreeSpinOrReturn())) {
          /* done */
        }
        break;
      }
      case 'COOLDOWN': {
        if (this.runTimer('cooldown', dt, () => {
          this.setState('IDLE');
          if (this.autoplay.tick(0)) this.spin();
        })) {
          /* done */
        }
        break;
      }
      default:
        break; // BONUS_GAME waits for completeBonusGame()
    }
  }

  // ---------------------------------------------------------------- internals
  private freeSpinsLeft = 0;

  private isFreeSpinState(): boolean {
    return this.freeSpinsLeft > 0 && (this.state === 'IDLE' || this.state === 'COOLDOWN');
  }

  private canAdjustBet(): boolean {
    return this.state === 'IDLE' && !this.autoplay.active && this.freeSpinsLeft === 0;
  }

  private scheduleNextReelStop(): void {
    this.setTimer('reelStop', this.config.motion.reelStopIntervalSeconds);
  }

  private stopCurrentReel(): void {
    this.emit('reel.stopped', this.nextReelToStop);
    this.nextReelToStop++;
    if (this.nextReelToStop < this.config.grid.reels) {
      this.setState('REEL_STOP');
      this.timers.set('reelGap', this.config.motion.reelStopIntervalSeconds / 2);
    } else {
      this.setState('SETTLE');
      this.timers.set('settle', this.config.motion.settleSeconds);
    }
  }

  private afterAllReelsStopped(): void {
    const r = this.lastResult;
    if (!r) {
      this.setState('IDLE');
      return;
    }
    this.emit('win.calculated', r.totalWin);
    if (r.totalWin > 0) {
      this.balance.credit(r.totalWin);
      this.emit('balance.changed', this.balance.balance);
      this.win.setWin(r.totalWin, r.winTier);
    }

    // Feature priority mirrors legacy: bonus pick-game interrupts, then free spins.
    if (r.bonusGameAwarded && this.config.features.bonusGame) {
      // Bank any simultaneous free-spin award; legacy pays line wins first, then enters the pick-game (free spins resume after it completes).
      if (r.freeSpinsAwarded > 0 && this.config.features.freeSpins) {
        this.pendingFreeSpins += r.freeSpinsAwarded;
      }
      this.emit('feature.bonusGameStarted', r.bonusPayline);
      this.setState('BONUS_GAME');
      return;
    }
    if (r.freeSpinsAwarded > 0 && this.config.features.freeSpins) {
      this.freeSpinsLeft += r.freeSpinsAwarded;
      this.emit('feature.freeSpinsAwarded', this.freeSpinsLeft);
      this.setState('FREE_SPINS_AWARD');
      this.timers.set('award', this.config.motion.freeSpinDelaySeconds);
      return;
    }
    this.beginPresentationOrFinish();
  }

  private beginPresentationOrFinish(): void {
    const r = this.lastResult;
    if (r && r.lineWins.length > 0) {
      this.paylineCursor = 0;
      this.setState('PAYLINE_ANIM');
      this.emit('payline.highlight', 0);
      this.timers.set('payline', this.config.motion.paylineHighlightSeconds);
    } else {
      this.setState('WIN_PRESENTATION');
      this.timers.set('present', 0.5);
    }
  }

  private advancePayline(): void {
    const r = this.lastResult;
    this.paylineCursor++;
    if (r && this.paylineCursor < r.lineWins.length) {
      this.emit('payline.highlight', this.paylineCursor);
      this.timers.set('payline', this.config.motion.paylineHighlightSeconds);
    } else {
      this.setState('WIN_PRESENTATION');
      this.timers.set('present', 0.8);
    }
  }

  private finishSpin(): void {
    this.setSpinPhase('windUp');
    this.emit('presentation.finished');
    this.autoplay.onSpinCompleted();
    this.emit('autoplay.tick', this.autoplay.remaining);
    if (this.freeSpinsLeft > 0) {
      this.setState('COOLDOWN');
      this.timers.set('cooldown', 0.2);
    } else {
      this.setState('IDLE');
    }
  }

  private beginNextFreeSpinOrReturn(): void {
    if (this.freeSpinsLeft > 0) {
      this.setState('COOLDOWN');
      this.timers.set('cooldown', 0.1);
    } else {
      this.setState('IDLE');
    }
  }

  get freeSpinsRemaining(): number {
    return this.freeSpinsLeft;
  }
}
