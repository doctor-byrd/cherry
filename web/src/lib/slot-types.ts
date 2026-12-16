// slot-types.ts

export type SymbolId = number;

export type SpinPhase =
  | 'IDLE'
  | 'WIND_UP'
  | 'SPINNING'
  | 'REEL_STOPPING'
  | 'PAYLINE_SHOW'
  | 'BONUS_PICK'
  | 'FREE_SPINS_INTRO';

export interface SpecialSymbolsConfig {
  wild: SymbolId;
  scatter: SymbolId;
  bonus: SymbolId;
}

export interface PayoutRule {
  symbol: SymbolId;
  count: number;
  multiplier: number;
  label?: string;
}

export interface BonusGameConfig {
  enabled: boolean;
  /** Number of consecutive bonus symbols from reel 0 along a payline to trigger. */
  triggerCount: number;
  pickCount: number;
  /** Multipliers applied to totalBet for each pickable box. */
  prizeMultipliers: number[];
}

export interface FreeSpinsConfig {
  enabled: boolean;
  /** Minimum scatter symbols anywhere on the grid to trigger. */
  triggerCount: number;
  awardedSpins: number;
}

export interface ReelPhysicsConfig {
  /** Legacy PlayCanvas frame-based parameters (normalized to 60fps). */
  windUpMaxSpeed: number;
  spinningMaxSpeed: number;
  velocityIncrementUp: number;
  velocityIncrementDown: number;
  /** Frame offsets (at 60fps) when reels 0..N-1 stop during normal spins. */
  normalStopFrames: number[];
  /** Frame offsets when a bonus near-miss tease occurs on reels 0 & 1. */
  bonusDelayStopFrames: number[];
  /** Frames between highlighted winning payline cycles. */
  paylineCycleFrames: number;
  /** Frames between auto-spins. */
  autoSpinDelayFrames: number;
  /** Frames before starting awarded free spins. */
  freeSpinIntroFrames: number;
}

export interface SlotThemeConfig {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  cabinetColor: string;
  paylineColor: string;
  ambientParticles: {
    enabled: boolean;
    count: number;
    colors: string[];
  };
}

export interface SlotMachineConfig {
  id: string;
  name: string;
  grid: {
    reels: number;
    rows: number;
  };
  /** Reel strips: array of symbol IDs per reel column. */
  reelStrips: SymbolId[][];
  /** Row index (0-based top-to-bottom) per reel for each active payline. */
  paylines: number[][];
  specialSymbols: SpecialSymbolsConfig;
  payouts: PayoutRule[];
  bets: {
    lineBetSteps: number[];
    defaultLineBetIndex: number;
    initialBalance: number;
    autoSpinOptions: number[];
  };
  freeSpins: FreeSpinsConfig;
  bonusGame: BonusGameConfig;
  physics: ReelPhysicsConfig;
  theme: SlotThemeConfig;
  symbolNames: Record<SymbolId, string>;
}

export interface LineWin {
  paylineIndex: number;
  rows: number[];
  symbol: SymbolId;
  count: number;
  multiplier: number;
  payout: number;
}

export interface SpinEvaluation {
  /** Visible symbol grid indexed as [reel][row]. */
  grid: SymbolId[][];
  /** Stop index on each reel strip. */
  stopIndices: number[];
  lineWins: LineWin[];
  totalWin: number;
  lineBet: number;
  totalBet: number;
  scatterCount: number;
  freeSpinsAwarded: number;
  bonusTriggered: boolean;
  bonusPaylineIndex: number;
  bonusNearMissDelay: boolean;
}

export interface SlotEngineEvents {
  'phase:change': { from: SpinPhase; to: SpinPhase };
  'spin:start': { totalBet: number; lineBet: number; isFreeSpin: boolean };
  'result:ready': SpinEvaluation;
  'reel:stop': { reelIndex: number; stops: SymbolId[] };
  'spin:complete': SpinEvaluation;
  'payline:highlight': { win: LineWin; cycleIndex: number; totalWins: number };
  'win:update': { displayedWin: number; targetWin: number };
  'balance:update': { displayedBalance: number; actualBalance: number };
  'bet:change': { lineBet: number; totalBet: number; activeLines: number };
  'autospin:change': { active: boolean; remaining: number };
  'freespins:change': { active: boolean; remaining: number; justAwarded: number };
  'bonus:start': { pickCount: number; prizes: number[] };
  'bonus:picked': { boxIndex: number; prize: number; totalBonusWin: number };
  'bonus:complete': { totalBonusWin: number };
  'sound:cue': {
    cue:
      | 'click'
      | 'reelStart'
      | 'reelStop'
      | 'nearMiss'
      | 'winSmall'
      | 'winMedium'
      | 'winBig'
      | 'freeSpins'
      | 'coinBurst';
  };
}
