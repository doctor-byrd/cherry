import type {
  LineWin,
  SlotEngineEvents,
  SlotMachineConfig,
  SpinEvaluation,
  SpinPhase,
  SymbolId,
} from './slot-types';

type Listener<T> = (payload: T) => void;

export type RngFn = () => number;

export function createSeededRng(seed: number): RngFn {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class SlotCoreEngine {
  public readonly config: SlotMachineConfig;
  private readonly rng: RngFn;
  private readonly listeners = new Map<keyof SlotEngineEvents, Set<Listener<unknown>>>();

  // Economy state
  private actualBalance: number;
  private displayedBalance: number;
  private betStepIndex: number;
  private currentWin = 0;
  private displayedWin = 0;

  // Spin & physics state
  private phase: SpinPhase = 'IDLE';
  private frameCounter = 0;
  private stoppedReels: boolean[];
  private currentEvaluation: SpinEvaluation | null = null;

  // Payline highlight cycle
  private paylineCycleIndex = 0;
  private paylineTimerFrames = 0;

  // Auto-spin & Free-spin state
  private autoSpinActive = false;
  private autoSpinsRemaining = 0;
  private autoSpinDelayCounter = -1;

  private freeSpinsActive = false;
  private freeSpinsRemaining = 0;
  private freeSpinsJustAwarded = false;

  // Bonus pick state
  private bonusPrizes: number[] = [];
  private bonusPickedIndices = new Set<number>();
  private totalBonusWin = 0;

  constructor(config: SlotMachineConfig, rng: RngFn = Math.random) {
    this.config = config;
    this.rng = rng;
    this.actualBalance = config.bets.initialBalance;
    this.displayedBalance = config.bets.initialBalance;
    this.betStepIndex = Math.min(
      Math.max(0, config.bets.defaultLineBetIndex),
      config.bets.lineBetSteps.length - 1
    );
    this.stoppedReels = new Array<boolean>(config.grid.reels).fill(true);
  }

  // ---- Event Bus -----------------------------------------------------------

  public on<K extends keyof SlotEngineEvents>(
    event: K,
    listener: Listener<SlotEngineEvents[K]>
  ): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as Listener<unknown>);
    return () => set?.delete(listener as Listener<unknown>);
  }

  private emit<K extends keyof SlotEngineEvents>(event: K, payload: SlotEngineEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    set.forEach((fn) => fn(payload));
  }
  // ---- Getters -------------------------------------------------------------

  public getPhase(): SpinPhase {
    return this.phase;
  }

  public getBalance(): number {
    return this.actualBalance;
  }

  public getDisplayedBalance(): number {
    return this.displayedBalance;
  }

  public getLineBet(): number {
    return this.config.bets.lineBetSteps[this.betStepIndex];
  }

  public getTotalBet(): number {
    return this.getLineBet() * this.config.paylines.length;
  }

  public getCurrentWin(): number {
    return this.currentWin;
  }

  public getDisplayedWin(): number {
    return this.displayedWin;
  }

  public getLastEvaluation(): SpinEvaluation | null {
    return this.currentEvaluation;
  }

  public isSpinning(): boolean {
    return (
      this.phase === 'WIND_UP' ||
      this.phase === 'SPINNING' ||
      this.phase === 'REEL_STOPPING'
    );
  }

  public canSpin(): boolean {
    if (this.isSpinning() || this.phase === 'BONUS_PICK') return false;
    return this.freeSpinsActive || this.actualBalance >= this.getTotalBet();
  }

  public getAutoSpinState(): { active: boolean; remaining: number } {
    return { active: this.autoSpinActive, remaining: this.autoSpinsRemaining };
  }

  public getFreeSpinState(): { active: boolean; remaining: number } {
    return { active: this.freeSpinsActive, remaining: this.freeSpinsRemaining };
  }

  // ---- Bet Controls --------------------------------------------------------

  public changeBetStep(delta: -1 | 1): void {
    if (this.isSpinning() || this.autoSpinActive || this.freeSpinsActive) return;
    const next = Math.min(
      Math.max(0, this.betStepIndex + delta),
      this.config.bets.lineBetSteps.length - 1
    );
    if (next === this.betStepIndex) return;
    this.betStepIndex = next;
    this.emit('sound:cue', { cue: 'click' });
    this.emitBetChange();
  }

  public setMaxBet(): void {
    if (this.isSpinning() || this.autoSpinActive || this.freeSpinsActive) return;
    this.betStepIndex = this.config.bets.lineBetSteps.length - 1;
    this.emit('sound:cue', { cue: 'click' });
    this.emitBetChange();
  }

  private emitBetChange(): void {
    this.emit('bet:change', {
      lineBet: this.getLineBet(),
      totalBet: this.getTotalBet(),
      activeLines: this.config.paylines.length,
    });
  }

  // ---- Auto Spin Controls --------------------------------------------------

  public startAutoSpin(count: number): void {
    if (this.isSpinning() || this.freeSpinsActive) return;
    this.autoSpinActive = true;
    this.autoSpinsRemaining = count;
    this.emit('sound:cue', { cue: 'click' });
    this.emit('autospin:change', { active: true, remaining: this.autoSpinsRemaining });
    this.spin();
  }

  public stopAutoSpin(): void {
    this.autoSpinActive = false;
    this.autoSpinsRemaining = 0;
    this.autoSpinDelayCounter = -1;
    this.emit('autospin:change', { active: false, remaining: 0 });
  }
  // ---- Spin Lifecycle ------------------------------------------------------

  public spin(): boolean {
    if (!this.canSpin()) return false;

    const isFree = this.freeSpinsActive && this.freeSpinsRemaining > 0;
    const totalBet = this.getTotalBet();
    const lineBet = this.getLineBet();

    // Snap displayed balance before deducting bet (matches legacy updateBalanceDisplay)
    this.displayedBalance = this.actualBalance;
    this.emit('balance:update', {
      displayedBalance: this.displayedBalance,
      actualBalance: this.actualBalance,
    });

    // Reset win display
    this.currentWin = 0;
    this.displayedWin = 0;
    this.emit('win:update', { displayedWin: 0, targetWin: 0 });

    if (this.autoSpinActive) {
      this.autoSpinsRemaining = Math.max(0, this.autoSpinsRemaining - 1);
      if (this.autoSpinsRemaining === 0) {
        this.autoSpinActive = false;
      }
      this.emit('autospin:change', {
        active: this.autoSpinActive,
        remaining: this.autoSpinsRemaining,
      });
    }

    if (isFree) {
      this.freeSpinsRemaining = Math.max(0, this.freeSpinsRemaining - 1);
      this.emit('freespins:change', {
        active: this.freeSpinsRemaining > 0,
        remaining: this.freeSpinsRemaining,
        justAwarded: 0,
      });
    } else {
      this.actualBalance -= totalBet;
      this.displayedBalance = this.actualBalance;
      this.emit('balance:update', {
        displayedBalance: this.displayedBalance,
        actualBalance: this.actualBalance,
      });
    }

    this.frameCounter = 0;
    this.stoppedReels.fill(false);
    this.paylineCycleIndex = 0;
    this.paylineTimerFrames = 0;
    this.freeSpinsJustAwarded = false;

    this.setPhase('WIND_UP');
    this.emit('sound:cue', { cue: 'reelStart' });
    this.emit('spin:start', { totalBet, lineBet, isFreeSpin: isFree });

    // Evaluate outcome immediately (matches legacy frame-1 getResult)
    this.currentEvaluation = this.evaluateSpin(lineBet, totalBet);
    this.emit('result:ready', this.currentEvaluation);

    return true;
  }

  /** Instant stop (slam stop) when player clicks during a spin. */
  public slamStop(): void {
    if (!this.isSpinning() || !this.currentEvaluation) return;
    for (let r = 0; r < this.config.grid.reels; r++) {
      if (!this.stoppedReels[r]) {
        this.stoppedReels[r] = true;
        this.emit('reel:stop', {
          reelIndex: r,
          stops: this.currentEvaluation.grid[r],
        });
      }
    }
    this.emit('sound:cue', { cue: 'reelStop' });
    this.onAllReelsStopped();
  }

  // ---- Analytic Reel Velocity Curve (Exact PlayCanvas @ 60fps Port) --------

  public getReelVelocityAt(elapsedSeconds: number): number {
    const {
      spinningMaxSpeed,
      velocityIncrementUp,
      velocityIncrementDown,
    } = this.config.physics;
    const frames = elapsedSeconds * 60;

    // Phase 1: "WIND UP" (frames 0..10)
    // Starts at 0 and increments by +0.005/frame for 10 frames (nudge UP in +Y)
    if (frames <= 10) {
      return Math.min(spinningMaxSpeed, velocityIncrementUp * frames);
    }

    // Phase 2: "SPINNING" (frame 10+)
    // Starts from peak wind-up velocity (+0.05) and decrements by -0.008/frame,
    // crossing 0 into a downward (-Y) drop capped at -0.5 (-spinningMaxSpeed)
    const peakWindUp = Math.min(spinningMaxSpeed, velocityIncrementUp * 10);
    const spinFrames = frames - 10;
    return Math.max(-spinningMaxSpeed, peakWindUp - velocityIncrementDown * spinFrames);
  }

  // ---- Frame Tick (drive from Babylon onBeforeRenderObservable) ------------

  public tick(deltaSeconds: number): void {
    const dt = Math.min(deltaSeconds, 0.05);
    const framesElapsed = dt * 60;

    // 1. Tiered roll-up for displayed balance & win counters
    this.tickRollUps();

    // 2. Spin reel stop schedule
    if (this.isSpinning() && this.currentEvaluation) {
      const prevFrame = Math.floor(this.frameCounter);
      this.frameCounter += framesElapsed;
      const currFrame = Math.floor(this.frameCounter);

      if (currFrame >= 10 && this.phase === 'WIND_UP') {
        this.setPhase('SPINNING');
      }

      const stopSchedule = this.currentEvaluation.bonusNearMissDelay
        ? this.config.physics.bonusDelayStopFrames
        : this.config.physics.normalStopFrames;

      for (let r = 0; r < this.config.grid.reels; r++) {
        const stopAt = stopSchedule[r] ?? 200 + r * 20;
        if (!this.stoppedReels[r] && prevFrame < stopAt && currFrame >= stopAt) {
          this.stoppedReels[r] = true;
          this.setPhase('REEL_STOPPING');

          this.emit('reel:stop', {
            reelIndex: r,
            stops: this.currentEvaluation.grid[r],
          });

          if (this.currentEvaluation.bonusNearMissDelay && r === 1) {
            this.emit('sound:cue', { cue: 'nearMiss' });
          } else {
            this.emit('sound:cue', { cue: 'reelStop' });
          }

          if (r === this.config.grid.reels - 1) {
            this.onAllReelsStopped();
          }
        }
      }
    }

    // 3. Winning payline highlight cycle
    if (
      this.phase === 'PAYLINE_SHOW' &&
      this.currentEvaluation &&
      this.currentEvaluation.lineWins.length > 0
    ) {
      this.paylineTimerFrames += framesElapsed;
      if (this.paylineTimerFrames >= this.config.physics.paylineCycleFrames) {
        this.paylineTimerFrames = 0;
        const wins = this.currentEvaluation.lineWins;
        this.paylineCycleIndex = (this.paylineCycleIndex + 1) % wins.length;
        this.emit('payline:highlight', {
          win: wins[this.paylineCycleIndex],
          cycleIndex: this.paylineCycleIndex,
          totalWins: wins.length,
        });
      }
    }

    // 4. Auto-spin / Free-spin next spin countdown
    if (this.autoSpinDelayCounter >= 0 && !this.isSpinning() && this.phase !== 'BONUS_PICK') {
      this.autoSpinDelayCounter += framesElapsed;
      const threshold = this.freeSpinsJustAwarded
        ? this.config.physics.freeSpinIntroFrames
        : this.config.physics.autoSpinDelayFrames;

      if (this.autoSpinDelayCounter >= threshold) {
        this.autoSpinDelayCounter = -1;
        this.freeSpinsJustAwarded = false;
        this.spin();
      }
    }
  }

  private tickRollUps(): void {
    // Legacy BalanceManager tiered step logic
    if (this.displayedBalance !== this.actualBalance) {
      const diff = Math.abs(this.displayedBalance - this.actualBalance);
      const step =
        diff <= 10 ? 1 : diff <= 100 ? 5 : diff <= 1000 ? 10 : diff <= 10000 ? 100 : 1000;
      if (this.displayedBalance > this.actualBalance) {
        this.displayedBalance = Math.max(this.actualBalance, this.displayedBalance - step);
      } else {
        this.displayedBalance = Math.min(this.actualBalance, this.displayedBalance + step);
      }
      this.emit('balance:update', {
        displayedBalance: this.displayedBalance,
        actualBalance: this.actualBalance,
      });
    }

    if (this.displayedWin !== this.currentWin) {
      const diff = Math.abs(this.displayedWin - this.currentWin);
      const step = Math.max(1, Math.ceil(diff / 12));
      this.displayedWin = Math.min(this.currentWin, this.displayedWin + step);
      this.emit('win:update', {
        displayedWin: this.displayedWin,
        targetWin: this.currentWin,
      });
    }
  }

  private onAllReelsStopped(): void {
    const evalResult = this.currentEvaluation;
    if (!evalResult) {
      this.setPhase('IDLE');
      return;
    }

    // Credit line wins
    if (evalResult.totalWin > 0) {
      this.currentWin = evalResult.totalWin;
      this.actualBalance += evalResult.totalWin;
      this.emit('win:update', { displayedWin: this.displayedWin, targetWin: this.currentWin });
      this.emit('balance:update', {
        displayedBalance: this.displayedBalance,
        actualBalance: this.actualBalance,
      });

      const ratio = evalResult.totalWin / evalResult.totalBet;
      if (ratio >= 25) {
        this.emit('sound:cue', { cue: 'winBig' });
        this.emit('sound:cue', { cue: 'coinBurst' });
      } else if (ratio >= 5) {
        this.emit('sound:cue', { cue: 'winMedium' });
        this.emit('sound:cue', { cue: 'coinBurst' });
      } else {
        this.emit('sound:cue', { cue: 'winSmall' });
      }
    }

    // Check Free Spins award
    if (evalResult.freeSpinsAwarded > 0) {
      this.stopAutoSpin();
      this.freeSpinsActive = true;
      this.freeSpinsRemaining += evalResult.freeSpinsAwarded;
      this.freeSpinsJustAwarded = true;
      this.emit('sound:cue', { cue: 'freeSpins' });
      this.emit('freespins:change', {
        active: true,
        remaining: this.freeSpinsRemaining,
        justAwarded: evalResult.freeSpinsAwarded,
      });
    } else if (this.freeSpinsRemaining === 0 && this.freeSpinsActive) {
      this.freeSpinsActive = false;
      this.emit('freespins:change', { active: false, remaining: 0, justAwarded: 0 });
    }

    this.emit('spin:complete', evalResult);

    // Check Bonus Game trigger
    if (evalResult.bonusTriggered && this.config.bonusGame.enabled) {
      this.stopAutoSpin();
      this.startBonusGame(evalResult.totalBet);
      return;
    }

    // Highlight winning paylines if any
    if (evalResult.lineWins.length > 0) {
      this.setPhase('PAYLINE_SHOW');
      this.paylineCycleIndex = 0;
      this.paylineTimerFrames = 0;
      this.emit('payline:highlight', {
        win: evalResult.lineWins[0],
        cycleIndex: 0,
        totalWins: evalResult.lineWins.length,
      });
    } else {
      this.setPhase('IDLE');
    }

    // Queue next auto-spin or free-spin if active
    if ((this.autoSpinActive && this.autoSpinsRemaining > 0) || this.freeSpinsRemaining > 0) {
      this.autoSpinDelayCounter = 0;
    }
  }

  // ---- Bonus Mini-Game -----------------------------------------------------

  private startBonusGame(totalBet: number): void {
    const { pickCount, prizeMultipliers } = this.config.bonusGame;
    this.bonusPickedIndices.clear();
    this.totalBonusWin = 0;

    // Shuffle multipliers and compute concrete prizes
    const pool = [...prizeMultipliers];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    this.bonusPrizes = Array.from(
      { length: pickCount },
      (_, idx) => Math.round((pool[idx % pool.length] ?? 2) * totalBet)
    );

    this.setPhase('BONUS_PICK');
    this.emit('bonus:start', { pickCount, prizes: [...this.bonusPrizes] });
  }

  public pickBonusBox(boxIndex: number): number | null {
    if (this.phase !== 'BONUS_PICK') return null;
    if (boxIndex < 0 || boxIndex >= this.bonusPrizes.length) return null;
    if (this.bonusPickedIndices.has(boxIndex)) return null;

    this.bonusPickedIndices.add(boxIndex);
    const prize = this.bonusPrizes[boxIndex];
    this.totalBonusWin += prize;
    this.currentWin += prize;
    this.actualBalance += prize;

    this.emit('sound:cue', { cue: 'coinBurst' });
    this.emit('bonus:picked', {
      boxIndex,
      prize,
      totalBonusWin: this.totalBonusWin,
    });
    this.emit('win:update', { displayedWin: this.displayedWin, targetWin: this.currentWin });
    this.emit('balance:update', {
      displayedBalance: this.displayedBalance,
      actualBalance: this.actualBalance,
    });

    // Complete bonus round after picking
    this.emit('bonus:complete', { totalBonusWin: this.totalBonusWin });
    this.setPhase('IDLE');

    if (this.freeSpinsRemaining > 0) {
      this.autoSpinDelayCounter = 0;
    }
    return prize;
  }

  // ---- Spin Evaluation (RNG + 20-Line Payout Matcher) ----------------------

  private evaluateSpin(lineBet: number, totalBet: number): SpinEvaluation {
    const { reels, rows } = this.config.grid;
    const { wild, scatter, bonus } = this.config.specialSymbols;

    const stopIndices: number[] = [];
    const grid: SymbolId[][] = [];

    for (let r = 0; r < reels; r++) {
      const strip = this.config.reelStrips[r];
      const stop = Math.floor(this.rng() * strip.length);
      stopIndices.push(stop);

      const col: SymbolId[] = [];
      for (let row = 0; row < rows; row++) {
        col.push(strip[(stop + row) % strip.length]);
      }
      grid.push(col);
    }

    // Count scatters anywhere on the grid
    let scatterCount = 0;
    for (let r = 0; r < reels; r++) {
      for (let row = 0; row < rows; row++) {
        if (grid[r][row] === scatter) scatterCount++;
      }
    }

    const freeSpinsAwarded =
      this.config.freeSpins.enabled && scatterCount >= this.config.freeSpins.triggerCount
        ? this.config.freeSpins.awardedSpins
        : 0;

    // Evaluate all paylines
    const lineWins: LineWin[] = [];
    let totalWin = 0;
    let bonusTriggered = false;
    let bonusPaylineIndex = -1;
    let bonusNearMissDelay = false;

    this.config.paylines.forEach((paylineRows, paylineIndex) => {
      const lineSymbols = paylineRows.map((rowIdx, reelIdx) => grid[reelIdx][rowIdx]);

      // Bonus near-miss tease (bonus symbols on reels 0 & 1)
      if (lineSymbols[0] === bonus && lineSymbols[1] === bonus) {
        bonusNearMissDelay = true;
      }

      // Bonus trigger (consecutive bonus symbols from reel 0)
      const neededBonus = this.config.bonusGame.triggerCount;
      if (
        this.config.bonusGame.enabled &&
        lineSymbols.slice(0, neededBonus).every((s) => s === bonus)
      ) {
        bonusTriggered = true;
        bonusPaylineIndex = paylineIndex;
      }

      // Find best standard symbol payout on this payline (with Wild substitution)
      let bestWin: LineWin | null = null;

      for (const rule of this.config.payouts) {
        if (rule.count > lineSymbols.length) continue;
        let matched = true;
        for (let i = 0; i < rule.count; i++) {
          const sym = lineSymbols[i];
          if (sym !== rule.symbol && sym !== wild) {
            matched = false;
            break;
          }
        }
        if (matched) {
          const payout = rule.multiplier * lineBet;
          if (!bestWin || payout > bestWin.payout) {
            bestWin = {
              paylineIndex,
              rows: [...paylineRows],
              symbol: rule.symbol,
              count: rule.count,
              multiplier: rule.multiplier,
              payout,
            };
          }
        }
      }

      if (bestWin) {
        lineWins.push(bestWin);
        totalWin += bestWin.payout;
      }
    });

    return {
      grid,
      stopIndices,
      lineWins,
      totalWin,
      lineBet,
      totalBet,
      scatterCount,
      freeSpinsAwarded,
      bonusTriggered,
      bonusPaylineIndex,
      bonusNearMissDelay,
    };
  }

  private setPhase(next: SpinPhase): void {
    if (this.phase === next) return;
    const prev = this.phase;
    this.phase = next;
    this.emit('phase:change', { from: prev, to: next });
  }
}
