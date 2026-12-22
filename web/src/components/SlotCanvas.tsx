import React, { useEffect, useRef } from 'react';
import { Galacean3DSlotMachine } from '../lib/galacean-slot-machine';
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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let machineInstance: Galacean3DSlotMachine | null = null;
    let disposed = false;

    void Galacean3DSlotMachine.create({
      canvas,
      uiContainer: container,
      config,
      seed,
      onSoundCue,
    }).then((machine) => {
      if (disposed) {
        machine.dispose();
        return;
      }
      machineInstance = machine;
    });

    return () => {
      disposed = true;
      machineInstance?.dispose();
      machineInstance = null;
    };
  }, [config, seed, onSoundCue]);

  return (
    <div
      ref={containerRef}
      className={className}
      style={{
        position: 'relative',
        width: '100%',
        height: '100vh',
        overflow: 'hidden',
        ...style,
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          outline: 'none',
        }}
      />
    </div>
  );
}

export default SlotCanvas;
