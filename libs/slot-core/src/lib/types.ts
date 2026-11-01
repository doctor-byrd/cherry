/**
 * Core data contracts for the generic slot engine.
 *
 * These types replace every hard-coded constant found in the legacy
 * PlayCanvas script (`archive/lucy-charms-playcanvas-script.js`) with a
 * declarative, JSON-serialisable `SlotGameConfig` ("theme pack"), so the
 * same engine can drive any slot game (Lucy Charms today, others later)
 * and be reused by web (R3F), mobile (Expo) and — eventually — the
 * server-authoritative implementation.
 */

/** A symbol id on a reel strip. Legacy Lucy Charms used 1..11. */
export type SymbolId = number;

/** Grid dimensions (reels = columns, rows = visible positions per reel). */
export interface GridConfig {
  reels: number;
  rows: number;
}

/**
 * One paytable entry: `symbol` matched consecutively from the left for
 * `count` positions pays `lineBet * multiplier`.
 *
 * Golden numbers ported from the legacy ladder
 * (`result1..result27` / `payout_mult1..payout_mult27`).
 */
export interface PaytableEntry {
  symbol: SymbolId;
  count: number;
  multiplier: number;
}

/** Special-symbol wiring. Legacy ids: wild = 9, scatter = 10, bonus = 11. */
export interface SpecialSymbolsConfig {
  /** Substitutes for any paying symbol on a line. */
  wild: SymbolId;
  /** Pays anywhere (counted across all visible positions); triggers free spins. */
  scatter: SymbolId;
  /** Triggers the bonus pick-game when it lands on consecutive reels of a line. */
  bonus: SymbolId;
}

/** Free-spins feature parameters (legacy: >= 3 scatters anywhere -> +10 spins). */
export interface FreeSpinsConfig {
  /** Scatter count anywhere on the grid required to award. */
  minScatter: number;
  /** Spins awarded per trigger. */
  awards: number;
  /** Optional extra awards when scatters land during the feature. */
  retrigger?: { minScatter: number; awards: number };
}

/** Bonus pick-game parameters (legacy: 3 bonus symbols on one line). */
export interface BonusGameConfig {
  /** Consecutive bonus symbols from the left on a single line required to trigger. */
  minBonusOnLine: number;
  /** Number of click-boxes presented to the player. */
  pickCount: number;
  /** Multiplier range applied to total bet per pick outcome. */
  prizeMultiplierRange: { min: number; max: number };
}

/**
 * Reel scroll physics — a faithful, frame-exact port of the legacy
 * `SlotMachineLogic` velocity model (PlayCanvas ran these updates at 60 fps):
 *
 *   WIND UP : velocity += incrementUpPerFrame   until maxSpeed or 10 frames
 *   SPINNING: velocity -= incrementDownPerFrame until -maxSpeed (reverse drift)
 *
 * The presentation layer integrates `velocityUnitsPerFrame * 60` against real
 * elapsed seconds, so the motion curve matches the original game exactly.
 */
export interface ReelMotionPhysics {
  /** Legacy `spinning_speed_max` == 0.5 world units per frame (@60fps). */
  maxSpeedUnitsPerFrame: number;
  /** Legacy `velocity_increment_up` == 0.005 / frame during wind-up. */
  incrementUpPerFrame: number;
  /** Legacy `velocity_increment_down` == 0.008 / frame while decelerating/reversing. */
  incrementDownPerFrame: number;
  /** Legacy `wind_up_frames` == 10 before the state flips to SPINNING. */
  windUpFrames: number;
}

/** Tunable presentation/motion constants extracted from the legacy physics. */
export interface MotionConfig {
  /** Seconds the reels wind up before reaching full speed (legacy: 10 frames). */
  windUpSeconds: number;
  /** Seconds between successive reel stops (legacy: 20 frames @60fps = 0.333s). */
  reelStopIntervalSeconds: number;
  /** Seconds after the last reel stops before win presentation begins. */
  settleSeconds: number;
  /** Seconds each winning payline is highlighted (legacy: timer = 1.5). */
  paylineHighlightSeconds: number;
  /** Delay before an auto-spin queues the next spin (legacy: 100/250 frames). */
  autoSpinDelaySeconds: number;
  freeSpinDelaySeconds: number;
  /** Exact legacy per-frame velocity ramp (see ReelMotionPhysics). */
  reelPhysics: ReelMotionPhysics;
}

/**
 * Ambient "Floating Particles" configuration — the generic replacement for
 * the legacy `standardButterfly` / `stoppingButterfly` scripts. Pure data:
 * the presentation layer renders them however it likes (procedural meshes,
 * three-nebula, RN views…), and can be switched off entirely via `enabled`.
 */
export interface FloatingParticlesConfig {
  /** Master on/off switch (legacy butterflies were always on). */
  enabled: boolean;
  /** Number of particles alive at once (legacy spawned a small flock). */
  count: number;
  /** Min/max lifetime in seconds before respawn (legacy refresh_timer 15..30 frames). */
  lifetimeSeconds: { min: number; max: number };
  /** Horizontal / vertical / depth spawn ranges in world units. */
  bounds: { x: number; y: number; z: number };
  /** Base drift speed in world units per second. */
  speed: number;
  /** Sine-path amplitude for the wandering flight curve. */
  wobbleAmplitude: number;
  /** Particle tint(s); presentation may pick per-particle entries. */
  colors: string[];
}

/** Win tier thresholds as multiples of TOTAL bet (legacy WinManager: 5x/25x/50x). */
export interface WinTierConfig {
  big: number;
  huge: number;
  massive: number;
}

/** Full declarative description of a slot game theme. */
export interface SlotGameConfig {
  name: string;
  grid: GridConfig;
  /** Reel strips keyed by reel index (0-based). Legacy `reel1_array..reel5_array`. */
  reelStrips: SymbolId[][];
  /**
   * Paylines as arrays of row indices (0-based) per reel — length must equal
   * `grid.reels`. Legacy `payline1_rows..payline20_rows`.
   */
  paylines: number[][];
  paytable: PaytableEntry[];
  specialSymbols: SpecialSymbolsConfig;
  features: {
    freeSpins?: FreeSpinsConfig;
    bonusGame?: BonusGameConfig;
  };
  /** Line-bet ladder. Legacy: [1, 5, 10, 20, 50, 100]. */
  bets: number[];
  /** Default index into `bets` (legacy started at bet_size = 5 -> index 1). */
  defaultBetIndex: number;
  /** Bet ladder step size when increasing/decreasing (legacy stepped 1->5->10->20->50->100). */
  linesCount: number;
  /** Starting balance for a fresh session (legacy: 1000 credits). */
  startingBalance: number;
  winTiers: WinTierConfig;
  motion: MotionConfig;
  /** Ambient floating particles (replaces the legacy "butterflies"). */
  floatingParticles?: FloatingParticlesConfig;
  rtpTarget?: number;
}

/** The visible window of symbols after a spin resolves: grid[reel][row]. */
export type Grid = SymbolId[][];

/** A single payline win. */
export interface LineWin {
  /** 1-based payline index (matches legacy numbering). */
  payline: number;
  symbol: SymbolId;
  /** Consecutive matched count (wilds included). */
  count: number;
  /** Credits won on this line (multiplier * lineBet). */
  amount: number;
  /** Row indices covered by the win (for highlight animation). */
  rows: number[];
}

export type WinTier = 'none' | 'normal' | 'big' | 'huge' | 'massive';

/** Result of evaluating stop positions against config — pure data, no engine refs. */
export interface SpinResult {
  grid: Grid;
  /** Stop index on each reel strip (seedable/replayable). */
  stopPositions: number[];
  lineWins: LineWin[];
  totalWin: number;
  scatterCount: number;
  freeSpinsAwarded: number;
  bonusGameAwarded: boolean;
  /** Payline index that carried the bonus trigger, if any. */
  bonusPayline: number;
  winTier: WinTier;
  /** Total bet staked for this spin (lineBet * linesCount). */
  totalBet: number;
  lineBet: number;
}
