/**
 * Plain-TS replacements for the legacy PlayCanvas HUD manager scripts
 * (balanceManager / betManager / winManager / autoPlayManager), stripped
 * of every `app.root.findByName(...)` dependency. Presentation layers bind
 * these to their own display primitives (drei <Text>, <Html>, uikit, RN…).
 */

/** Stepped count-up cadence ported from legacy BalanceManager/WinManager.update. */
export function displayIncrement(delta: number): number {
  const a = Math.abs(delta);
  if (a <= 10) return 1;
  if (a <= 100) return 5;
  if (a <= 1000) return 10;
  if (a <= 10000) return 100;
  return 1000;
}

export class BalanceState {
  balance: number;
  displayedBalance = 0;

  constructor(startingBalance: number) {
    this.balance = startingBalance;
    this.displayedBalance = startingBalance;
  }

  canAfford(amount: number): boolean {
    return this.balance >= amount;
  }

  /** Deduct a stake; returns false (and changes nothing) when short. */
  debit(amount: number): boolean {
    if (!this.canAfford(amount)) return false;
    this.balance -= amount;
    return true;
  }

  credit(amount: number): void {
    this.balance += amount;
  }

  /** Call once per rendered frame with delta seconds to animate the counter. */
  tick(dt: number): void {
    if (this.displayedBalance === this.balance) return;
    const step = displayIncrement(this.balance - this.displayedBalance);
    // Legacy incremented once per frame at 60fps; scale to real time.
    const frames = Math.max(1, dt * 60);
    if (this.displayedBalance > this.balance) {
      this.displayedBalance = Math.max(this.balance, this.displayedBalance - step * frames);
    } else {
      this.displayedBalance = Math.min(this.balance, this.displayedBalance + step * frames);
    }
  }
}

export class BetState {
  private ladder: number[];
  index: number;
  readonly linesCount: number;

  constructor(ladder: number[], defaultIndex: number, linesCount: number) {
    this.ladder = ladder;
    this.index = Math.min(Math.max(defaultIndex, 0), ladder.length - 1);
    this.linesCount = linesCount;
  }

  get lineBet(): number {
    return this.ladder[this.index];
  }

  get totalBet(): number {
    return this.lineBet * this.linesCount;
  }

  /** Locked while spinning/auto/free-spins — enforced by the engine FSM. */
  increase(): void {
    if (this.index < this.ladder.length - 1) this.index++;
  }

  decrease(): void {
    if (this.index > 0) this.index--;
  }

  max(): void {
    this.index = this.ladder.length - 1;
  }
}

export type WinTierDisplay = 'none' | 'normal' | 'big' | 'huge' | 'massive';

export class WinState {
  winAmount = 0;
  displayedWin = 0;
  tier: WinTierDisplay = 'none';
  /** Frames-equivalent counter controlling the win banner fade-out. */
  hideCounter = -1;

  setWin(amount: number, tier: WinTierDisplay): void {
    this.winAmount = amount;
    this.tier = tier;
    this.displayedWin = 0;
    this.hideCounter = amount > 0 ? 0 : -1;
  }

  tick(dt: number): void {
    if (this.displayedWin !== this.winAmount) {
      const step = displayIncrement(this.winAmount - this.displayedWin);
      const frames = Math.max(1, dt * 60);
      this.displayedWin = Math.min(this.winAmount, this.displayedWin + step * frames);
    } else if (this.hideCounter >= 0) {
      this.hideCounter += dt * 60;
      if (this.hideCounter >= 100) {
        this.hideCounter = -1;
        this.tier = 'none';
      }
    }
  }
}

export class AutoPlayController {
  active = false;
  remaining = 0;
  private queueTimer = -1;

  constructor(private delaySeconds: number) {}

  start(count: number): void {
    this.active = true;
    this.remaining = count;
  }

  stop(): void {
    this.active = false;
    this.remaining = 0;
    this.queueTimer = -1;
  }

  onSpinCompleted(): void {
    if (!this.active) return;
    this.remaining--;
    if (this.remaining <= 0) {
      this.stop();
      return;
    }
    this.queueTimer = 0;
  }

  /** Returns true exactly once when the next auto-spin should fire. */
  tick(dt: number): boolean {
    if (this.queueTimer < 0) return false;
    this.queueTimer += dt;
    if (this.queueTimer >= this.delaySeconds) {
      this.queueTimer = -1;
      return true;
    }
    return false;
  }
}
