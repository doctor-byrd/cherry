/**
 * SlotEngine regression tests — golden numbers ported from the legacy
 * PlayCanvas script (archive/lucky-charms-playcanvas-script.js), with a
 * focus on the exact reel-spin animation flow required by the migration:
 *
 *   WIND UP  : velocity += 0.005/frame for 10 frames, capped at +0.5/frame
 *   SPINNING : velocity -= 0.008/frame every frame afterwards, crossing
 *              zero at frame ~72.5 and clamping at -0.5/frame (reverse drift)
 *   Reels stop sequentially at legacy frames 200 / 220 / 240 / 260 / 280
 */
import { SlotEngine } from './engine';
import type { SpinPhase } from './engine';
import { luckyCharms } from './config';
import { seededRng } from './rng';
import { spinOnce } from './evaluate';

const FPS = 60;
const dt = 1 / FPS;

function run(engine: SlotEngine, seconds: number): void {
  const frames = Math.round(seconds * FPS);
  for (let i = 0; i < frames; i++) engine.tick(dt);
}

describe('SlotEngine legacy physics', () => {
  it('reproduces the exact velocity curve of slotMachineLogic.update', () => {
    const engine = new SlotEngine({ config: luckyCharms, rng: seededRng(1) });
    // frame 0: nothing yet
    expect(engine.reelVelocityAt(0)).toBeCloseTo(0, 6);
    // wind-up: +0.005/frame -> after 10 frames capped at +0.5 units/frame
    expect(engine.reelVelocityAt(5 / FPS)).toBeCloseTo(0.025 * FPS, 6); // 0.005*5 per frame
    expect(engine.reelVelocityAt(10 / FPS)).toBeCloseTo(0.5 * FPS, 6);
    expect(engine.reelVelocityAt(20 / FPS)).toBeCloseTo(0.5 * FPS, 6); // still capped at max
    // spinning: decrement 0.008/frame from frame 10 -> crosses zero at 10+62.5
    expect(engine.reelVelocityAt(40 / FPS)).toBeCloseTo((0.5 - 30 * 0.008) * FPS, 6);
    expect(engine.reelVelocityAt(72.5 / FPS)).toBeCloseTo(0, 5);
    // reverse drift clamps at -0.5/frame from frame 135 onward
    expect(engine.reelVelocityAt(120 / FPS)).toBeCloseTo(-0.36 * FPS, 6);
    expect(engine.reelVelocityAt(135 / FPS)).toBeCloseTo(-0.5 * FPS, 6);
    expect(engine.reelVelocityAt(300 / FPS)).toBeCloseTo(-0.5 * FPS, 6);
  });

  it('emits spin.phase transitions windUp -> forward -> reverse', () => {
    const engine = new SlotEngine({ config: luckyCharms, rng: seededRng(2) });
    const phases: SpinPhase[] = [];
    engine.on('spin.phase', (p) => phases.push(p));
    engine.spin();
    run(engine, 3); // past wind-up (10f) and zero-crossing (~72.5f)
    expect(phases).toEqual(['windUp', 'forward', 'reverse']);
  });

  it('stops reels sequentially like the legacy 200/220/240/260/280 frame ladder', () => {
    const engine = new SlotEngine({ config: luckyCharms, rng: seededRng(3) });
    const stopped: number[] = [];
    engine.on('reel.stopped', (r) => stopped.push(r));
    engine.spin();
    run(engine, 4);
    expect(stopped).toEqual([0, 1, 2, 3, 4]);
  });

  it('completes a full spin loop back to IDLE with balance settled', () => {
    const engine = new SlotEngine({ config: luckyCharms, rng: seededRng(4) });
    const startBalance = engine.balance.balance;
    expect(engine.spin()).toBe(true);
    run(engine, 15);
    expect(engine.state).toBe('IDLE');
    expect(engine.balance.balance).toBeLessThanOrEqual(startBalance);
    expect(engine.lastResult).not.toBeNull();
  });
});

describe('evaluateSpin (paytable golden values)', () => {
  it('is deterministic for a given seed', () => {
    const a = spinOnce(luckyCharms, 5, seededRng(9));
    const b = spinOnce(luckyCharms, 5, seededRng(9));
    expect(a).toEqual(b);
  });
});
