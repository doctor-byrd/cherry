/**
 * Theme-pack configs. All constants here were extracted from the legacy implementation
 * (SlotMachineLogic.initialize / createPaylines / resultN+payout_multN ladder).
 */
import { SlotGameConfig, PaytableEntry } from './types';

/** The 27-entry legacy paytable ladder (`result1..27` × `payout_mult1..27`). */
const LUCKY_PAYTABLE: PaytableEntry[] = [
  // 3-of-a-kind (symbols 1..8)
  { symbol: 1, count: 3, multiplier: 10 },
  { symbol: 2, count: 3, multiplier: 15 },
  { symbol: 3, count: 3, multiplier: 15 },
  { symbol: 4, count: 3, multiplier: 20 },
  { symbol: 5, count: 3, multiplier: 20 },
  { symbol: 6, count: 3, multiplier: 25 },
  { symbol: 7, count: 3, multiplier: 30 },
  { symbol: 8, count: 3, multiplier: 40 },
  // 4-of-a-kind
  { symbol: 1, count: 4, multiplier: 25 },
  { symbol: 2, count: 4, multiplier: 50 },
  { symbol: 3, count: 4, multiplier: 50 },
  { symbol: 4, count: 4, multiplier: 75 },
  { symbol: 5, count: 4, multiplier: 80 },
  { symbol: 6, count: 4, multiplier: 100 },
  { symbol: 7, count: 4, multiplier: 150 },
  { symbol: 8, count: 4, multiplier: 225 },
  // 5-of-a-kind
  { symbol: 1, count: 5, multiplier: 50 },
  { symbol: 2, count: 5, multiplier: 100 },
  { symbol: 3, count: 5, multiplier: 100 },
  { symbol: 4, count: 5, multiplier: 200 },
  { symbol: 5, count: 5, multiplier: 200 },
  { symbol: 6, count: 5, multiplier: 300 },
  { symbol: 7, count: 5, multiplier: 500 },
  { symbol: 8, count: 5, multiplier: 1200 },
  // 2-of-a-kind (only high symbols 6/7/8 paid in the legacy game)
  { symbol: 6, count: 2, multiplier: 2 },
  { symbol: 7, count: 2, multiplier: 2 },
  { symbol: 8, count: 2, multiplier: 3 },
];

/**
 * Lucky Charms — first theme pack, faithful port of the legacy machine:
 * 5×3 grid, weighted strips with wild(9)/scatter(10)/bonus(11),
 * 20 paylines, bet ladder 1→5→10→20→50→100 × 20 lines.
 */
export const luckyCharms: SlotGameConfig = {
  name: 'lucky-charms',
  grid: { reels: 5, rows: 3 },
  reelStrips: [
    // reel1_array
    [1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 6, 7, 7, 7, 8, 8, 8, 9, 10, 11, 11],
    // reel2_array
    [1, 1, 1, 1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 5, 5, 6, 6, 6, 6, 7, 7, 7, 7, 8, 8, 8, 8, 9, 10, 11, 11],
    // reel3_array
    [1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 9, 10, 11],
    // reel4_array
    [1, 1, 1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 7, 7, 7, 8, 8, 9, 10],
    // reel5_array
    [1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 7, 8, 8, 8, 9, 10],
  ],
  // paylineN_rows arrays (1-based rows converted to 0-based indices)
  paylines: [
    [0, 0, 0, 0, 0], // payline1
    [1, 1, 1, 1, 1], // payline2
    [2, 2, 2, 2, 2], // payline3
    [0, 1, 2, 1, 0], // payline4
    [2, 1, 0, 1, 2], // payline5
    [1, 0, 0, 0, 1], // payline6
    [1, 2, 2, 2, 1], // payline7
    [0, 0, 1, 2, 2], // payline8
    [2, 2, 1, 0, 0], // payline9
    [1, 2, 1, 0, 1], // payline10
    [1, 0, 1, 2, 1], // payline11
    [0, 1, 1, 1, 0], // payline12
    [2, 1, 1, 1, 2], // payline13
    [0, 1, 0, 1, 0], // payline14
    [2, 1, 2, 1, 2], // payline15
    [1, 1, 0, 1, 1], // payline16
    [1, 1, 2, 1, 1], // payline17
    [0, 0, 1, 0, 0], // payline18
    [2, 2, 1, 2, 2], // payline19
    [1, 2, 1, 2, 1], // payline20
  ],
  paytable: LUCKY_PAYTABLE,
  specialSymbols: { wild: 9, scatter: 10, bonus: 11 },
  features: {
    freeSpins: { minScatter: 3, awards: 10 },
    bonusGame: { minBonusOnLine: 3, pickCount: 3, prizeMultiplierRange: { min: 1, max: 5 } },
  },
  bets: [1, 5, 10, 20, 50, 100],
  defaultBetIndex: 1, // legacy bet_size started at 5
  linesCount: 20, // all 20 lines always active; total bet = lineBet * 20
  startingBalance: 1000,
  winTiers: { big: 5, huge: 25, massive: 50 },
  motion: {
    windUpSeconds: 10 / 60, // legacy wind_up_frames == 10
    reelStopIntervalSeconds: 20 / 60, // reels stopped at frames 200/220/240/260/280
    settleSeconds: 20 / 60,
    paylineHighlightSeconds: 1.5, // legacy drawPayLine timer = 1.5
    autoSpinDelaySeconds: 100 / 60, // next_auto_spin_timer < 100
    freeSpinDelaySeconds: 250 / 60, // free-spin resume timer < 250
    // Exact legacy velocity model (SlotMachineLogic.initialize):
    reelPhysics: {
      maxSpeedUnitsPerFrame: 0.5, // spinning_speed_max
      incrementUpPerFrame: 0.005, // velocity_increment_up
      incrementDownPerFrame: 0.008, // velocity_increment_down
      windUpFrames: 10, // wind_up_frames before SPINNING state
    },
  },
  // Ambient "Floating Particles" — generic replacement for the legacy
  // standardButterfly scripts; set enabled:false to turn them off entirely.
  floatingParticles: {
    enabled: true,
    count: 4,
    lifetimeSeconds: { min: 15 / 60, max: 30 / 60 }, // legacy refresh_timer 15..30 frames
    bounds: { x: 4.6, y: 2.5, z: 1.5 }, // legacy spawn ranges around the symbol grid
    speed: 0.4,
    wobbleAmplitude: 0.8,
    colors: ['#c4b5fd', '#a78bfa'],
  },
};

/**
 * Minimal second theme to prove the engine is generic: 3 reels × 3 rows,
 * 3 paylines, no wild/scatter/bonus features, own paytable.
 */
export const classicThreeReeler: SlotGameConfig = {
  name: 'classic-three',
  grid: { reels: 3, rows: 3 },
  reelStrips: [
    [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5],
    [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5],
    [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5],
  ],
  paylines: [
    [0, 0, 0],
    [1, 1, 1],
    [2, 2, 2],
  ],
  paytable: [
    { symbol: 1, count: 2, multiplier: 2 },
    { symbol: 2, count: 2, multiplier: 3 },
    { symbol: 3, count: 2, multiplier: 5 },
    { symbol: 4, count: 2, multiplier: 8 },
    { symbol: 5, count: 2, multiplier: 15 },
    { symbol: 1, count: 3, multiplier: 10 },
    { symbol: 2, count: 3, multiplier: 20 },
    { symbol: 3, count: 3, multiplier: 40 },
    { symbol: 4, count: 3, multiplier: 80 },
    { symbol: 5, count: 3, multiplier: 200 },
  ],
  specialSymbols: { wild: -1, scatter: -1, bonus: -1 },
  features: {},
  bets: [1, 2, 5, 10],
  defaultBetIndex: 0,
  linesCount: 3,
  startingBalance: 500,
  winTiers: { big: 5, huge: 25, massive: 50 },
  motion: {
    windUpSeconds: 0.2,
    reelStopIntervalSeconds: 0.4,
    settleSeconds: 0.3,
    paylineHighlightSeconds: 1.2,
    autoSpinDelaySeconds: 1.5,
    freeSpinDelaySeconds: 3,
    reelPhysics: {
      maxSpeedUnitsPerFrame: 0.5,
      incrementUpPerFrame: 0.005,
      incrementDownPerFrame: 0.008,
      windUpFrames: 10,
    },
  },
  floatingParticles: {
    enabled: false, // second theme proves the particles are fully optional
    count: 0,
    lifetimeSeconds: { min: 1, max: 2 },
    bounds: { x: 3, y: 2, z: 1 },
    speed: 0.3,
    wobbleAmplitude: 0.5,
    colors: ['#94a3b8'],
  },
};
