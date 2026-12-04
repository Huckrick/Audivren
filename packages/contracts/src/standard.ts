import type { AudioError, Id, Result } from './host.js';
import type { EventHandle } from './buffer.js';
export interface ParameterScope { emitterId?: Id; instanceId?: Id }
export interface StandardPostOptions { emitterId?: Id; rtpc?: Readonly<Record<number, number>>; switches?: Readonly<Record<number, string>> }
export interface StandardEventHandle extends EventHandle {
  pause(): Result<void>;
  resume(): Result<void>;
  setRTPC(id: Id, value: number): Result<void>;
  setSwitch(id: Id, value: string): Result<void>;
  error(): AudioError | undefined;
}
