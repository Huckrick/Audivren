import type { FilterControl, Id, Result } from '@audivren/contracts';
export interface WebFilterExtension extends FilterControl {
  connectVoice(id: Id, input: AudioNode): Result<{ output: AudioNode; disconnect(): void }>;
  inspect(): { filters: number };
  dispose(): void;
}
