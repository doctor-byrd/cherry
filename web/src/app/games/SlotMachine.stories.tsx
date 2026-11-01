/**
 * SlotMachine stories — deliverable from GAME-MIGRATION-PLAN.md §B:
 * "<SlotMachine config={luckyCharms} /> story in Storybook, driven entirely
 * by props + engine events — swapping luckyCharms for another JSON theme
 * proves genericity."
 *
 * Run with: npx nx storybook web  →  Web/Game/SlotMachine
 */
import React from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { SlotMachine } from './SlotMachine';
import { luckyCharms, classicThreeReeler } from '@project/slot-core';

const meta: Meta<typeof SlotMachine> = {
  title: 'Web/Game/SlotMachine',
  component: SlotMachine,
  parameters: { layout: 'fullscreen' },
  tags: ['autodocs'],
  argTypes: {
    seed: { control: { type: 'number' } },
    autoStart: { control: 'boolean' },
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
