import { assembleBufferRuntime } from './assemble.js';
import type { BufferRuntimeOptions } from './assemble.js';
export type { BufferRuntimeOptions } from './assemble.js';
export function createBufferRuntime(options: BufferRuntimeOptions = {}) { return assembleBufferRuntime(options).runtime; }
export type BufferRuntime = ReturnType<typeof createBufferRuntime>;
