/**
 * Audio abstraction for the slot presentation layer — the web/Three.js
 * replacement for PlayCanvas's `pc.sound` system
 * (`app.root.findByName("Sounds").findByName("Reel Sounds").sound.play("Click")`).
 *
 * Howler.js is wired in here (client-side only — never inside @project/slot-core).
 * The game itself stays asset-free by default: with no tracks registered the
 * manager simply no-ops, so adding sound to any theme is a drop-in:
 *
 *   registerAudioTracks({
 *     click: '/audio/click.mp3',
 *     reelStart: '/audio/reel-start.mp3',
 *     reelStop: '/audio/reel-stop.mp3',   // legacy "Reel Stop" per-reel cue
 *     win1: '/audio/win-1.mp3', ... win5,
 *     freeSpins: '/audio/free-spins.mp3',
 *     bonusNearMiss: '/audio/near-miss.mp3',
 *   });
 *
 * Key names mirror the legacy cues ("Click", "Reel Start", "Reel Stop",
 * "Win 1..5", "Free Spins", "Near Miss") so themes can reuse the original
 * audio assets unchanged.
 */
import { Howl, Howler } from 'howler';

export type SlotSoundName =
  | 'click'
  | 'reelStart'
  | 'reelStop'
  | 'win1'
  | 'win2'
  | 'win3'
  | 'win4'
  | 'win5'
  | 'freeSpins'
  | 'bonusNearMiss'
  | 'coinBurst';

export interface SlotAudioManager {
  play(name: SlotSoundName): void;
  stopAll(): void;
}

/** Lazily-created Howls keyed by sound name; missing tracks are silent no-ops. */
export class HowlerSlotAudio implements SlotAudioManager {
  private howls = new Map<string, Howl>();

  constructor(private tracks: Partial<Record<SlotSoundName, string>> = {}) {}

  /** Register (or replace) a src for a cue at runtime; usable before first play. */
  register(name: SlotSoundName, src: string): void {
    this.tracks[name] = src;
    this.howls.get(name)?.unload();
    this.howls.delete(name);
  }

  play(name: SlotSoundName): void {
    const src = this.tracks[name];
    if (!src) return; // asset-free mode: nothing to play, never throws
    let howl = this.howls.get(name);
    if (!howl) {
      howl = new Howl({ src: [src], format: ['mp3'], html5: true });
      this.howls.set(name, howl);
    }
    howl.play();
  }

  stopAll(): void {
    for (const howl of this.howls.values()) howl.stop();
  }
}

/** No-op implementation (used by tests / muted presentations). */
export const silentAudio: SlotAudioManager = {
  play: () => undefined,
  stopAll: () => undefined,
};

// ---- module-level convenience registry -------------------------------------
// Lets an app wire real files once at bootstrap without prop-drilling.
let sharedTracks: Partial<Record<SlotSoundName, string>> = {};
let shared: HowlerSlotAudio | null = null;

export function registerAudioTracks(tracks: Partial<Record<SlotSoundName, string>>): void {
  sharedTracks = { ...sharedTracks, ...tracks };
  shared = null; // rebuild lazily with the new map
}

export function getSlotAudio(): SlotAudioManager {
  if (Object.keys(sharedTracks).length === 0) return silentAudio;
  if (!shared) shared = new HowlerSlotAudio(sharedTracks);
  return shared;
}

/** Respect the browser/user mute state globally (Howler master switch). */
export function setAudioMuted(muted: boolean): void {
  Howler.mute(muted);
}
