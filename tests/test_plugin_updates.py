import hashlib
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile
from py_modules import plugin_updates as u

CURRENT = '0.1.6-m1-rc.5'
NEXT = '0.1.7-m1-rc.6'

def payload(version=NEXT, extra=None):
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w') as z:
        for path, data in {'plugin.json': json.dumps({'name': u.NAME, 'api_version': 1, 'flags': []}), 'package.json': json.dumps({'name': 'deckfloat-keyboard', 'version': version}), 'main.py': '', 'dist/index.js': 'export default {}'}.items():
            z.writestr(u.NAME + '/' + path, data)
        if extra:
            z.writestr(extra, 'bad')
    return out.getvalue()

def release(version=NEXT, data=None):
    data = data if data is not None else payload(version)
    return {'tag_name': 'v' + version, 'draft': False, 'body': 'notes', 'assets': [{'name': u.ASSET, 'state': 'uploaded', 'id': 1, 'size': len(data), 'digest': 'sha256:' + hashlib.sha256(data).hexdigest()}]}

class UpdateTests(unittest.TestCase):
    def test_versions(self):
        self.assertGreater(u.version_key('v0.1.6-m1-rc.10'), u.version_key(CURRENT))
        self.assertGreater(u.version_key('0.1.6'), u.version_key(CURRENT))
        self.assertIsNone(u.version_key('latest'))
        self.assertIsNone(u.candidate([release(CURRENT), release('0.1.5-m1-rc.4')], CURRENT))
        r = release(); self.assertEqual(u.candidate([r], CURRENT)['version'], NEXT)
        r['draft'] = True; self.assertIsNone(u.candidate([r], CURRENT))
        r['draft'] = False; r['assets'][0]['digest'] = None; self.assertIsNone(u.candidate([r], CURRENT))
    def test_archive(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d)/'a.zip'
            path.write_bytes(payload()); u.validate_archive(path, NEXT)
            for data in (payload(extra='../evil'), payload(extra=u.NAME+'/../evil'), payload(version=CURRENT), b'not zip'):
                path.write_bytes(data)
                with self.assertRaises((ValueError, zipfile.BadZipFile)):
                    u.validate_archive(path, NEXT)
    def test_prepare(self):
        data = payload(); offer = {'status': 'available', **u.candidate([release(data=data)], CURRENT)}
        with tempfile.TemporaryDirectory() as d, patch.dict(os.environ, {'DECKY_PLUGIN_RUNTIME_DIR': d}), patch.object(u, 'check', return_value=offer), patch.object(u, 'token', return_value=''), patch.object(u, 'request', return_value=data) as req, patch.object(u.os, 'geteuid', return_value=Path(d).stat().st_uid):
            self.assertEqual(u.prepare(CURRENT, offer['sha256'])['status'], 'changed'); req.assert_not_called()
            # The actual root guard is exercised separately; tests may run as root in CI.
            if os.geteuid() == 0:
                self.assertEqual(u.prepare(NEXT, offer['sha256'])['status'], 'unavailable')
            else:
                result = u.prepare(NEXT, offer['sha256']); self.assertEqual(result['status'], 'ready')
                self.assertEqual(Path(result['path']).read_bytes(), data)
                req.return_value = b'corrupt'; self.assertEqual(u.prepare(NEXT, offer['sha256'])['status'], 'checksum')
    def test_check(self):
        with patch.object(u, 'request', return_value=json.dumps([release()]).encode()), patch.object(u, 'token', return_value=''):
            self.assertEqual(u.check()['status'], 'available')
        with patch.object(u, 'request', side_effect=OSError()), patch.object(u, 'token', return_value=''):
            self.assertEqual(u.check()['status'], 'network')
