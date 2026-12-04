"""Package only the verified static artifact, never the source repository/master."""
from pathlib import Path
import hashlib
import json
import zipfile

root = Path('.tools/m0-site')
stage = json.loads(Path('config/development-stage.json').read_text())['workPackage']
report = json.loads(Path(f'reports/{stage}/deployment-report.json').read_text())
if not report['passed'] or report['scope'] != 'complete-m0-site':
    raise SystemExit('Complete static artifact has not passed deployment checks')
output = Path(f'.tools/audivren-m0-{stage.lower()}.zip')
files = sorted(p for p in root.rglob('*') if p.is_file())
if sorted(p.relative_to(root).as_posix() for p in files) != sorted(f['path'] for f in report['files']):
    raise SystemExit('Artifact inventory changed; run build:static again')
expected = {f['path']: f for f in report['files']}
with zipfile.ZipFile(output, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
    for path in files:
        name = path.relative_to(root).as_posix()
        data = path.read_bytes()
        if path.is_symlink() or len(data) != expected[name]['bytes'] or hashlib.sha256(data).hexdigest() != expected[name]['sha256']:
            raise SystemExit('Artifact changed during packaging')
        info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = 0o100644 << 16
        archive.writestr(info, data)
print(json.dumps({'output': str(output), 'bytes': output.stat().st_size, 'files': len(files), 'buildId': report['buildId']}))
