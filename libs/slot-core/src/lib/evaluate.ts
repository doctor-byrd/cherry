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

interface LineMatch {
  symbol: SymbolId;
  count: number;
}

/**
 * Determine the effective base symbol and consecutive-run length of a line,
 * replicating the legacy `checkForPayouts` ternary ladder exactly:
 *  - The run extends while each cell equals the base symbol or the wild (9).
 *  - A line starting with a wild takes the base symbol from the first
 *    non-wild cell in the run (falling back to the last run cell).
 *  - Scatters (10) never participate in on-line wins — they pay by count
 *    anywhere on the grid instead (see `countScatters`).
 */
function lineRunMatch(line: SymbolId[], wild: SymbolId, scatter: SymbolId): LineMatch | null {
  if (line.length === 0) return null;
  let symbol: SymbolId;
  let count = 0;
  if (line[0] === wild) {
    // Wild-led line: base symbol is the first non-wild inside the wild run.
    let i = 0;
    while (i < line.length && line[i] === wild) i++;
    symbol = i < line.length ? line[i] : line[0];
  } else {
    symbol = line[0];
  }
  if (symbol === scatter || symbol === wild) return null; // no on-line payout
  for (const cell of line) {
    if (cell === symbol || cell === wild) count++;
    else break;
  }
  return { symbol, count };
}

/**
 * Legacy-parity per-line payout lookup.
 *
 * The legacy machine built a virtual array of `count × symbol` and compared
 * it against `result1..27` — an EXACT length+symbol match. A run longer than
 * the paytable's max count for that symbol therefore paid nothing (e.g. four
 * 6s did not pay the 3-of-a-kind prize). We reproduce that behaviour here so
 * ported themes stay faithful; themes that want "at least N" semantics can
 * simply list every reachable count in their paytable.
 */
export function findPaytableEntry(
  config: SlotGameConfig,
  symbol: SymbolId,
  count: number
): { multiplier: number } | null {
  const entry = config.paytable.find((p) => p.symbol === symbol && p.count === count);
  return entry ? { multiplier: entry.multiplier } : null;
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
    const { wild, scatter } = config.specialSymbols;

  for (let p = 0; p < config.paylines.length; p++) {
    const rows = config.paylines[p];
    const line = readPayline(grid, rows);
    // Scatters pay anywhere (counted across the grid), bonus triggers are
    // detected separately — neither pays on-line, matching the legacy machine.
    const match = lineRunMatch(line, wild, scatter);
    if (!match) continue;
    const entry = findPaytableEntry(config, match.symbol, match.count);
    if (!entry) continue;
    lineWins.push({
      payline: p + 1,
      symbol: match.symbol,
      count: match.count,
      amount: entry.multiplier * lineBet,
      rows: rows.slice(0, match.count),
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
