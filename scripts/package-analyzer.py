"""Package only central parser source; no database, secret, raw demo or map pack."""
import gzip
import hashlib
import io
import json
from pathlib import Path
import tarfile

root = Path(__file__).resolve().parents[1]
version = json.loads((root / 'package.json').read_text(encoding='utf-8'))['version']
names = {'LICENSE', '.dockerignore', 'requirements.txt', 'deploy/analyzer.Dockerfile', 'deploy/compose.yaml'}
names.update(str(p.relative_to(root)).replace('\\', '/') for p in (root / 'backend').glob('*.py'))
names.update({'backend/map-data.json', 'backend/esplay-pool.json'})
output = root / 'release' / ('scout-analyzer-' + version + '.tar.gz')
output.parent.mkdir(exist_ok=True)
with output.open('wb') as destination, gzip.GzipFile(fileobj=destination, mode='wb', filename='', mtime=0) as compressed:
    with tarfile.open(fileobj=compressed, mode='w') as archive:
        for name in sorted(names):
            path = root / name
            if path.is_symlink() or not path.resolve().is_relative_to(root):
                raise ValueError('Unsafe source path')
            data = path.read_bytes()
            info = tarfile.TarInfo(name)
            info.mode = 0o644
            info.size = len(data)
            info.mtime = 0
            archive.addfile(info, io.BytesIO(data))
checksum = hashlib.sha256(output.read_bytes()).hexdigest()
output.with_suffix('.gz.sha256').write_text(checksum + '  ' + output.name + '\n', encoding='utf-8')
print(json.dumps({'archive': str(output), 'files': len(names), 'bytes': output.stat().st_size, 'sha256': checksum}))
