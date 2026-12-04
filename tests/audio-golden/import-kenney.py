"""Import selected unmodified CC0 WAV masters from the author's published archive."""
import hashlib
import json
import pathlib
import wave
import zipfile
import io

ROOT = pathlib.Path(__file__).resolve().parents[2]
archive = ROOT / '.tools/kenney-ui-wav.zip'
expected = '66026b9e39859b85964dbb3ee7a2d1fc46a6a406bb3e97c8b0defee0e25fb369'
assert hashlib.sha256(archive.read_bytes()).hexdigest() == expected
selected = ['click1.wav', 'click2.wav', 'click3.wav', 'click4.wav', 'click5.wav',
            'mouseclick1.wav', 'rollover1.wav', 'rollover2.wav',
            'rollover3.wav', 'switch1.wav', 'switch2.wav', 'switch3.wav']
out = ROOT / 'tests/audio-golden/kenney'
out.mkdir(exist_ok=True)
records = []
with zipfile.ZipFile(archive) as z:
    (out / 'readme.txt').write_bytes(z.read('readme.txt'))
    for name in selected:
        data = z.read(name)
        with wave.open(io.BytesIO(data)) as w:
            info = dict(channels=w.getnchannels(), sampleRateHz=w.getframerate(), frames=w.getnframes(), bitsPerSample=w.getsampwidth()*8)
        (out / name).write_bytes(data)
        records.append(dict(file=name, bytes=len(data), sha256=hashlib.sha256(data).hexdigest(), **info))
source = dict(author='Kenney', license='CC0-1.0', licenseUrl='https://creativecommons.org/publicdomain/zero/1.0/',
              sourcePage='https://opengameart.org/content/51-ui-sound-effects-buttons-switches-and-clicks',
              download='https://opengameart.org/sites/default/files/UI_SFX_Set.zip', archiveSha256=expected,
              checkedAt='2026-11-30', modifications='none; selected original lossless WAV files', files=records)
(out / 'SOURCES.json').write_text(json.dumps(source, indent=2) + '\n')
print(f'Imported {len(records)} unique original WAV masters from author CC0 archive.')
