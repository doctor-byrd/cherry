// lucky-charms.config.ts

import type { SlotMachineConfig } from './slot-types';

const REEL_1_STRIP = Array.of(
  1, 1, 1, 1,
  2, 2, 2, 2,
  3, 3, 3,
  4, 4, 4,
  5, 5, 5, 5,
  6, 6, 6, 6,
  7, 7, 7,
  8, 8, 8,
  9,
  10,
  11, 11
);

const REEL_2_STRIP = Array.of(
  1, 1, 1, 1, 1,
  2, 2, 2,
  3, 3, 3, 3,
  4, 4, 4,
  5, 5,
  6, 6, 6, 6,
  7, 7, 7, 7,
  8, 8, 8, 8,
  9,
  10,
  11, 11
);

const REEL_3_STRIP = Array.of(
  1, 1, 1, 1,
  2, 2, 2, 2,
  3, 3, 3, 3,
  4, 4, 4,
  5, 5, 5,
  6, 6, 6,
  7, 7, 7,
  8, 8,
  9,
  10,
  11
);

const REEL_4_STRIP = Array.of(
  1, 1, 1, 1,
  2, 2, 2,
  3, 3, 3, 3,
  4, 4, 4, 4,
  5, 5, 5, 5,
  6, 6,
  7, 7, 7,
  8, 8,
  9,
  10
);

const REEL_5_STRIP = Array.of(
  1, 1, 1,
  2, 2, 2, 2,
  3, 3, 3,
  4, 4, 4, 4,
  5, 5, 5,
  6, 6, 6,
  7, 7, 7, 7,
  8, 8, 8,
  9,
  10
);

// All 20 paylines (0 = top row, 1 = middle row, 2 = bottom row)
const PAYLINES_20: number[][] = [
  Array.of(0, 0, 0, 0, 0), // Payline 1
  Array.of(1, 1, 1, 1, 1), // Payline 2
  Array.of(2, 2, 2, 2, 2), // Payline 3
  Array.of(0, 1, 2, 1, 0), // Payline 4
  Array.of(2, 1, 0, 1, 2), // Payline 5
  Array.of(1, 0, 0, 0, 1), // Payline 6
  Array.of(1, 2, 2, 2, 1), // Payline 7
  Array.of(0, 0, 1, 2, 2), // Payline 8
  Array.of(2, 2, 1, 0, 0), // Payline 9
  Array.of(1, 2, 1, 0, 1), // Payline 10
  Array.of(1, 0, 1, 2, 1), // Payline 11
  Array.of(0, 1, 1, 1, 0), // Payline 12
  Array.of(2, 1, 1, 1, 2), // Payline 13
  Array.of(0, 1, 0, 1, 0), // Payline 14
  Array.of(2, 1, 2, 1, 2), // Payline 15
  Array.of(1, 1, 0, 1, 1), // Payline 16
  Array.of(1, 1, 2, 1, 1), // Payline 17
  Array.of(0, 0, 1, 0, 0), // Payline 18
  Array.of(2, 2, 1, 2, 2), // Payline 19
  Array.of(1, 2, 1, 2, 1), // Payline 20
];

export const LUCKY_CHARMS_CONFIG: SlotMachineConfig = {
  id: 'lucky-charms',
  name: 'Lucky Charms',
  grid: {
    reels: 5,
    rows: 3,
  },
  reelStrips: [
    REEL_1_STRIP,
    REEL_2_STRIP,
    REEL_3_STRIP,
    REEL_4_STRIP,
    REEL_5_STRIP,
  ],
  paylines: PAYLINES_20,
  specialSymbols: {
    wild: 9,
    scatter: 10,
    bonus: 11,
  },
  // All 27 payout combinations from the original PlayCanvas result1..result27
  payouts: [
    // 2-of-a-kind (high symbols 6, 7, 8)
    { symbol: 6, count: 2, multiplier: 2, label: '2x Unicorn' },
    { symbol: 7, count: 2, multiplier: 2, label: '2x Lucky Seven' },
    { symbol: 8, count: 2, multiplier: 3, label: '2x Pot of Gold' },

    // 3-of-a-kind
    { symbol: 1, count: 3, multiplier: 10, label: '3x Top Hat' },
    { symbol: 2, count: 3, multiplier: 15, label: '3x Golden Key' },
    { symbol: 3, count: 3, multiplier: 15, label: '3x Shooting Star' },
    { symbol: 4, count: 3, multiplier: 20, label: '3x Lucky Penny' },
    { symbol: 5, count: 3, multiplier: 20, label: '3x Horseshoe' },
    { symbol: 6, count: 3, multiplier: 25, label: '3x Unicorn' },
    { symbol: 7, count: 3, multiplier: 30, label: '3x Lucky Seven' },
    { symbol: 8, count: 3, multiplier: 40, label: '3x Pot of Gold' },

    // 4-of-a-kind
    { symbol: 1, count: 4, multiplier: 25, label: '4x Top Hat' },
    { symbol: 2, count: 4, multiplier: 50, label: '4x Golden Key' },
    { symbol: 3, count: 4, multiplier: 50, label: '4x Shooting Star' },
    { symbol: 4, count: 4, multiplier: 75, label: '4x Lucky Penny' },
    { symbol: 5, count: 4, multiplier: 80, label: '4x Horseshoe' },
    { symbol: 6, count: 4, multiplier: 100, label: '4x Unicorn' },
    { symbol: 7, count: 4, multiplier: 150, label: '4x Lucky Seven' },
    { symbol: 8, count: 4, multiplier: 225, label: '4x Pot of Gold' },

    // 5-of-a-kind
    { symbol: 1, count: 5, multiplier: 50, label: '5x Top Hat' },
    { symbol: 2, count: 5, multiplier: 100, label: '5x Golden Key' },
    { symbol: 3, count: 5, multiplier: 100, label: '5x Shooting Star' },
    { symbol: 4, count: 5, multiplier: 200, label: '5x Lucky Penny' },
    { symbol: 5, count: 5, multiplier: 200, label: '5x Horseshoe' },
    { symbol: 6, count: 5, multiplier: 300, label: '5x Unicorn' },
    { symbol: 7, count: 5, multiplier: 500, label: '5x Lucky Seven' },
    { symbol: 8, count: 5, multiplier: 1200, label: '5x Pot of Gold' },
  ],
  bets: {
    lineBetSteps: Array.of(1, 5, 10, 20, 50, 100),
    defaultLineBetIndex: 1, // 5 per line * 20 lines = 100 total bet
    initialBalance: 1000,
    autoSpinOptions: Array.of(10, 25, 50, 100),
  },
  freeSpins: {
    enabled: true,
    triggerCount: 3,
    awardedSpins: 10,
  },
  bonusGame: {
    enabled: true,
    triggerCount: 3,
    pickCount: 3,
    prizeMultipliers: Array.of(2, 3, 5, 8, 10, 15, 25),
  },
  physics: {
    windUpMaxSpeed: -0.5,
    spinningMaxSpeed: 0.5,
    velocityIncrementUp: 0.005,
    velocityIncrementDown: 0.008,
    normalStopFrames: Array.of(200, 220, 240, 260, 280),
    bonusDelayStopFrames: Array.of(200, 220, 520, 540, 560),
    paylineCycleFrames: 290,
    autoSpinDelayFrames: 100,
    freeSpinIntroFrames: 250,
  },
  theme: {
    primaryColor: '#7c3aed',
    secondaryColor: '#1e1b4b',
    accentColor: '#fbbf24',
    cabinetColor: '#0f172a',
    paylineColor: '#fbbf24',
    ambientParticles: {
      enabled: true,
      count: 14,
      colors: Array.of('#c084fc', '#f472b6', '#fde047', '#34d399'),
    },
  },
  symbolNames: {
    1: 'Top Hat',
    2: 'Golden Key',
    3: 'Shooting Star',
    4: 'Lucky Penny',
    5: 'Horseshoe',
    6: 'Unicorn',
    7: 'Lucky Seven',
    8: 'Pot of Gold',
    9: 'Four-Leaf Clover (Wild)',
    10: 'Golden Acorn (Scatter)',
    11: 'Mystery Charm Box (Bonus)',
  },
};
