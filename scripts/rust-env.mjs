import { resolve, delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';
export const root = fileURLToPath(new URL('../', import.meta.url));
export const toolRoot = resolve(root, '.tools');
export const rustEnv = {
  ...process.env,
  CARGO_HOME: resolve(toolRoot, 'cargo'),
  RUSTUP_HOME: resolve(toolRoot, 'rustup'),
  CARGO_TARGET_DIR: resolve(root, 'target'),
  PATH: `${resolve(toolRoot, 'cargo/bin')}${delimiter}${process.env.PATH ?? ''}`,
};
export const cargo = resolve(rustEnv.CARGO_HOME, 'bin', process.platform === 'win32' ? 'cargo.exe' : 'cargo');
