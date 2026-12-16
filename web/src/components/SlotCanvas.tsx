import React, { useEffect, useRef } from 'react';
import { BabylonSlotMachine } from '../lib/babylon-slot-machine';
import { LUCKY_CHARMS_CONFIG } from '../lib/lucky-charms.config';
import type { SlotEngineEvents, SlotMachineConfig } from '../lib/slot-types';

export interface SlotCanvasProps {
  config?: SlotMachineConfig;
  seed?: number;
  onSoundCue?: (cue: SlotEngineEvents['sound:cue']['cue']) => void;
  className?: string;
  style?: React.CSSProperties;
}

export function SlotCanvas({
  config = LUCKY_CHARMS_CONFIG,
  seed,
  onSoundCue,
  className,
  style,
}: SlotCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    const machine = new BabylonSlotMachine({
      canvas: canvasRef.current,
      config,
      seed,
      onSoundCue,
    });
    return () => machine.dispose();
  }, [config, seed, onSoundCue]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{
        width: '100%',
        height: '100vh',
        display: 'block',
        outline: 'none',
        ...style,
      }}
    />
  );
}

export default SlotCanvas;
