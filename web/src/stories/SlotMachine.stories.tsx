/**
 * SlotMachine stories — deliverable from GAME-MIGRATION-PLAN.md §B:
 * "<SlotMachine config={luckyCharms} /> story in Storybook, driven entirely
 * by props + engine events — swapping luckyCharms for another JSON theme
 * proves genericity."
 *
 * Run with: npx nx storybook web  →  Web/Game/SlotMachine
 */
import type { Meta, StoryObj } from '@storybook/react';
import { luckyCharms, classicThreeReeler } from '@project/slot-core';
import SlotMachine from '../games/SlotMachine';
import { silentAudio } from '../games/audio';



const meta: Meta<typeof SlotMachine> = {
  title: 'Web/Games/SlotMachine',
  component: SlotMachine,
  parameters: { layout: 'fullscreen' },
  tags: ['autodocs'],
  argTypes: {
    seed: { control: { type: 'number' } },
    autoStart: { control: 'boolean' },
    particlesEnabled: { control: { type: 'boolean' }, description: 'Ambient floating-particle layer (replaces the legacy butterflies)' },
  },
};

export default meta;
type Story = StoryObj<typeof SlotMachine>;

/** Faithful port of the legacy Lucky Charms machine (5×3, 20 lines). */
export const LuckyCharms: Story = {
  args: { config: luckyCharms, seed: 42, autoStart: true },
};

/** Same component, different JSON theme pack — proves the engine is generic. */
export const ClassicThreeReeler: Story = {
  args: { config: classicThreeReeler, seed: 7, autoStart: true },
};

/** Deterministic replay: identical seed renders identical spins. */
export const SeededReplay: Story = {
  args: { config: luckyCharms, seed: 1337, autoStart: false },
};

/**
 * Exact legacy reel physics demo: wind-up ramp (+0.005/frame for 10 frames),
 * forward spin at +0.5/frame, then the signature reverse drift (-0.008/frame
 * past zero, clamped at -0.5) before each reel snaps back to grid alignment
 * (GSAP settle tween). Audio is muted here because the storybook build stays
 * asset-free — wire registerAudioTracks({...}) in an app shell to enable the
 * Howler cues ("Click", "Reel Start", per-reel "Reel Stop", "Win 1..5").
 */
export const LegacyPhysics: Story = {
  args: { config: luckyCharms, seed: 4242, autoStart: true, audio: silentAudio, particlesEnabled: false },
};

/** Floating particles OFF via prop override, even though the theme enables them. */
export const NoParticles: Story = {
  args: { config: luckyCharms, seed: 99, autoStart: true, particlesEnabled: false },
};