import type { Meta, StoryObj } from '@storybook/react-vite';
import { SlotCanvas } from '../components/SlotCanvas';
import { LUCKY_CHARMS_CONFIG } from '../lib/lucky-charms.config';
import type { SlotMachineConfig } from '../lib/slot-types';

const meta: Meta<typeof SlotCanvas> = {
  title: 'Web/Games/GalaceanSlotMachine',
  component: SlotCanvas,
  parameters: {
    layout: 'fullscreen',
  },
  tags: ['autodocs'],
  argTypes: {
    seed: {
      control: { type: 'number' },
      description: 'Optional deterministic RNG seed for repeatable spins',
    },
    onSoundCue: { action: 'sound:cue' },
  },
};

export default meta;
type Story = StoryObj<typeof SlotCanvas>;

/** Full standalone Lucky Charms port (5x3, 20 paylines, procedural 3D symbols & HUD). */
export const LuckyCharms: Story = {
  args: {
    config: LUCKY_CHARMS_CONFIG,
  },
};

/** Deterministic seed for repeatable QA testing of paylines, free spins, and bonus triggers. */
export const DeterministicSeed: Story = {
  args: {
    config: LUCKY_CHARMS_CONFIG,
    seed: 1337,
  },
};

/** High-roller preset starting with 25,000 credits and ambient particles disabled. */
const HIGH_ROLLER_CONFIG: SlotMachineConfig = {
  ...LUCKY_CHARMS_CONFIG,
  id: 'lucky-charms-vip',
  name: 'Lucky Charms VIP',
  bets: {
    ...LUCKY_CHARMS_CONFIG.bets,
    initialBalance: 25000,
    defaultLineBetIndex: 4, // 50 per line * 20 lines = 1,000 total bet
  },
  theme: {
    ...LUCKY_CHARMS_CONFIG.theme,
    primaryColor: '#d97706',
    accentColor: '#fde047',
    ambientParticles: {
      ...LUCKY_CHARMS_CONFIG.theme.ambientParticles,
      enabled: false,
    },
  },
};

export const HighRollerNoParticles: Story = {
  args: {
    config: HIGH_ROLLER_CONFIG,
    seed: 42,
  },
};
