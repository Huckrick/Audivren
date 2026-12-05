import { describe, expect, it } from 'vitest';
import { DEFAULT_SPATIAL_PREVIEW, sceneDistance, sceneDistanceCurve, scenePreviewGain } from '../../apps/studio-ui/src/preview-spatial.js';

describe('Studio spatial preview', () => {
  it('uses the movable listener and keeps the preview gain on the displayed Core distance curve', () => {
    const preview = { ...DEFAULT_SPATIAL_PREVIEW, listenerZ: 3, maxDistance: 2, rolloff: 2 };
    expect(sceneDistance(preview)).toBe(4);
    expect(scenePreviewGain(preview)).toBeCloseTo(1 / 3);
    expect(sceneDistanceCurve(preview, 4).at(-1)).toBeCloseTo(scenePreviewGain(preview));
  });

  it('auditions upper and lower hemispheres around the emitter, independently of listener yaw', () => {
    const preview = { ...DEFAULT_SPATIAL_PREVIEW, y: 0, listenerY: -1, z: 0, yawDeg: 130 };
    expect(scenePreviewGain({ ...preview, coverage: 'sphere' })).toBeCloseTo(1);
    expect(scenePreviewGain({ ...preview, coverage: 'upper' })).toBeLessThan(0.00001);
    expect(scenePreviewGain({ ...preview, coverage: 'lower' })).toBeCloseTo(1);
    expect(scenePreviewGain({ ...preview, listenerY: 1, coverage: 'upper' })).toBeCloseTo(1);
  });
});
