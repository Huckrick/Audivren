"""Deterministic distinct test content; not a replacement for real recording quality tests."""
import array
import hashlib
import json
import math
import pathlib
import sys
import wave

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / '.tools/stress-sources'
OUT.mkdir(exist_ok=True)
records = []
for i in range(186):
    rate = 48000
    channels = 1 if i % 2 == 0 else 2
    duration = [0.25, 0.5, 1, 2, 4][i % 5]
    frames = int(duration * rate)
    frequency = 160 + i * 17
    data = array.array('h')
    for frame in range(frames):
        t = frame / rate
        envelope = min(1, frame / 240, (frames - 1 - frame) / 720)
        for c in range(channels):
            f = frequency + c * (37 + i % 11)
            value = 0.3 * envelope * (math.sin(2 * math.pi * f * t) + 0.2 * math.sin(2 * math.pi * (f * 2 + i + 1) * t))
            data.append(round(value * 32767))
    if sys.byteorder != 'little':
        data.byteswap()
    name = f'generated-{i:03}.wav'
    with wave.open(str(OUT / name), 'wb') as w:
        w.setnchannels(channels)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(data.tobytes())
    records.append(dict(source=f'.tools/stress-sources/{name}', sourceHash=hashlib.sha256((OUT / name).read_bytes()).hexdigest(), channels=channels, frames=frames, sampleRateHz=rate, durationSec=duration, frequencyHz=frequency, provenance='internal-generated-test-content', licenseRef='internal-synthetic'))
(OUT / 'sources.json').write_text(json.dumps(records, indent=2) + '\n')
print(f'Generated {len(records)} different-content lossless test sources.')
