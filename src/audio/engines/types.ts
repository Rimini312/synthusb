import type { EngineSink } from "../../midi/noteTracker";

/**
 * Contrato que cumplirá TODO motor de Onda (sustractivo, FM, wavetable,
 * granular…, etapas 2+). Un motor:
 *  - implementa EngineSink (recibe órdenes de voz ya resueltas por el tracker),
 *  - se carga bajo demanda y se libera con dispose(),
 *  - se configura mediante presets JSON serializables.
 */
export interface Engine extends EngineSink {
  readonly id: string;
  /** Nodo de salida del motor (se conecta al bus maestro). */
  readonly output: AudioNode;
  applyPreset(preset: EnginePreset): void;
  /** Nº de voces sonando ahora mismo (para el indicador de la UI). */
  voiceCount(): number;
  /** Libera nodos, buffers y desconecta. El motor no puede reutilizarse. */
  dispose(): void;
}

/**
 * Esquema de preset. Los presets son datos, no código: añadir un preset
 * nuevo es añadir un JSON, sin tocar el núcleo.
 */
export interface EnginePreset {
  name: string;
  engine: string;
  version: number;
  polyphony: number;
  /** Parámetros específicos del motor (validados por el propio motor). */
  parameters: Record<string, number | string | boolean>;
  effects?: Record<string, number | string | boolean>;
  tags?: string[];
  description?: string;
}
