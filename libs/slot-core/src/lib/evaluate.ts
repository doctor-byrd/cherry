/**
 * Pure spin evaluation — the clean rewrite of the legacy nested-ternary
 * `checkForPayouts`/`calculateWinAmount` ladder
 * (archive/lucy-charms-playcanvas-script.js lines ~1889–1990).
 *
 * Semantics preserved from the legacy machine:
 *  - Left-to-right consecutive matching on each payline.
 *  - Wild (symbol 9) substitutes for any paying symbol and extends a run;
 *    an all-wild line pays as its highest-value symbol (legacy loop over
 *    i=1..9 with `9 != payline[k]` short-circuits naturally produced this).
 *  - A non-matching, non-wild symbol caps the run length.
 *  - Scatter (10) counts anywhere on the grid (all visible rows); >= 3 awards
 *    free spins. Bonus (11) needs `minBonusOnLine` consecutive bonus symbols
 *    from reel 1 on a single payline.
 *  - Payout = paytable multiplier × lineBet, summed across winning lines.
 */
import { SlotGameConfig, Grid, SpinResult, LineWin, SymbolId, WinTier } from './types';
import { Rng, shuffle } from './rng';

/** Build the visible grid window from stop positions on shuffled strips. */
export function buildGrid(config: SlotGameConfig, rng: Rng): { grid: Grid; stopPositions: number[] } {
  const { rows } = config.grid;
  const grid: Grid = [];
  const stopPositions: number[] = [];
  for (let r = 0; r < config.grid.reels; r++) {
    const strip = shuffle(config.reelStrips[r], rng);
    // Legacy picked stop in [0, len-1]; guard wrap-around so a full window always fits.
    const maxStop = Math.max(0, strip.length - rows);
    const stop = rng.int(0, maxStop);
    stopPositions.push(stop);
    grid.push(strip.slice(stop, stop + rows));
  }
  return { grid, stopPositions };
}

/** Read one payline's symbols off the grid. */
export function readPayline(grid: Grid, paylineRows: number[]): SymbolId[] {
  return paylineRows.map((row, reel) => grid[reel][row]);
}

interface BestMatch {
  symbol: SymbolId;
  count: number;
}

/**
 * Find the best left-to-right consecutive match on a single line.
 * Returns null when no paying combination exists.
 */
function bestLineMatch(line: SymbolId[], config: SlotGameConfig): BestMatch | null {
  const { wild } = config.specialSymbols;
  const paySymbols = new Set(config.paytable.map((p) => p.symbol));

  // Candidate base symbols: first non-wild on the line, plus every paying
  // symbol (so an all-wild prefix can pay as the highest-value candidate).
  const candidates: SymbolId[] = [];
  for (const s of line) {
    if (s !== wild && paySymbols.has(s)) {
      candidates.push(s);
      break;
    }
  }
  for (const s of paySymbols) if (!candidates.includes(s)) candidates.push(s);

  let best: BestMatch | null = null;
  let bestMultiplier = 0;

  for (const sym of candidates) {
    // Count consecutive run from the left: sym or wild continues, anything else stops.
    let count = 0;
    let sawRealSym = false;
    for (const cell of line) {
      if (cell === sym) {
        count++;
        sawRealSym = true;
      } else if (cell === wild) {
        count++;
      } else {
        break;
      }
    }
    // An all-wild run is credited to this symbol only if it beats other candidates;
    // require at least one real symbol OR that the run starts with wilds (legacy parity).
    if (count === 0) continue;
    if (!sawRealSym && line[0] !== wild) continue;

    const entry = [...config.paytable]
      .filter((p) => p.symbol === sym && p.count <= count)
      .sort((a, b) => b.count - a.count || b.multiplier - a.multiplier)[0];
    if (entry && entry.multiplier > bestMultiplier) {
      bestMultiplier = entry.multiplier;
      best = { symbol: sym, count: Math.min(count, entry.count) };
    } else if (entry && entry.multiplier === bestMultiplier && best && count > best.count) {
      best = { symbol: sym, count: Math.min(count, entry.count) };
    }
  }
  return best;
}

/** Classify win tier using legacy WinManager thresholds (multiples of total bet). */
export function classifyWin(totalWin: number, totalBet: number, config: SlotGameConfig): WinTier {
  if (totalWin <= 0) return 'none';
  const { big, huge, massive } = config.winTiers;
  if (totalWin >= massive * totalBet) return 'massive';
  if (totalWin >= huge * totalBet) return 'huge';
  if (totalWin >= big * totalBet) return 'big';
  return 'normal';
}

/** Count scatter symbols anywhere among the visible grid positions. */
export function countScatters(grid: Grid, scatter: SymbolId): number {
  let n = 0;
  for (const reel of grid) for (const cell of reel) if (cell === scatter) n++;
  return n;
}

/** Detect N consecutive bonus symbols from reel 1 on any single payline. */
export function findBonusPayline(grid: Grid, config: SlotGameConfig): number {
  const need = config.features.bonusGame?.minBonusOnLine ?? 0;
  if (need <= 0) return -1;
  for (let p = 0; p < config.paylines.length; p++) {
    const line = readPayline(grid, config.paylines[p]);
    let run = 0;
    for (const cell of line) {
      if (cell === config.specialSymbols.bonus) run++;
      else break;
    }
    if (run >= need) return p + 1; // 1-based payline number, legacy style
  }
  return -1;
}

/**
 * Evaluate a resolved grid into a full SpinResult. Pure function — safe to
 * run on server later with seeded stop positions for replayability.
 */
export function evaluateSpin(config: SlotGameConfig, grid: Grid, lineBet: number): SpinResult {
  const totalBet = lineBet * config.linesCount;
  const lineWins: LineWin[] = [];

  for (let p = 0; p < config.paylines.length; p++) {
    const rows = config.paylines[p];
    const line = readPayline(grid, rows);
    // Skip lines whose leading cells are special-only (scatters pay anywhere,
    // bonus handled separately) — matches legacy where 10/11 never paid on-line.
    const match = bestLineMatch(line, config);
    if (!match) continue;
    const entry = config.paytable.find((e) => e.symbol === match.symbol && e.count === match.count);
    if (!entry) continue;
    lineWins.push({
      payline: p + 1,
      symbol: entry.symbol,
      count: entry.count,
      amount: entry.multiplier * lineBet,
      rows: rows.slice(0, entry.count),
    });
  }

  const totalWin = lineWins.reduce((sum, w) => sum + w.amount, 0);
  const scatterCount = countScatters(grid, config.specialSymbols.scatter);

  let freeSpinsAwarded = 0;
  const fs = config.features.freeSpins;
  if (fs && scatterCount >= fs.minScatter) freeSpinsAwarded = fs.awards;

  const bonusPayline = findBonusPayline(grid, config);

  return {
    grid,
    stopPositions: [],
    lineWins,
    totalWin,
    scatterCount,
    freeSpinsAwarded,
    bonusGameAwarded: bonusPayline > 0,
    bonusPayline,
    winTier: classifyWin(totalWin, totalBet, config),
    totalBet,
    lineBet,
  };
}

/** Convenience: pick stop positions AND evaluate in one call (client-side mode). */
export function spinOnce(config: SlotGameConfig, lineBet: number, rng: Rng): SpinResult {
  const { grid, stopPositions } = buildGrid(config, rng);
  const result = evaluateSpin(config, grid, lineBet);
  return { ...result, stopPositions };
}
