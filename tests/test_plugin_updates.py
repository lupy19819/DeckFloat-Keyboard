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

CURRENT = '0.1.8-m1-rc.7'
NEXT = '0.1.9-m1-rc.8'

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
        self.assertGreater(u.version_key('v0.1.8-m1-rc.10'), u.version_key(CURRENT))
        self.assertGreater(u.version_key('0.1.8'), u.version_key(CURRENT))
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
        with patch.object(u, 'installed_version', return_value=CURRENT), patch.object(u, 'request', return_value=json.dumps([release()]).encode()), patch.object(u, 'token', return_value=''):
            self.assertEqual(u.check()['status'], 'available')
        with patch.object(u, 'installed_version', return_value=NEXT), patch.object(u, 'request', return_value=json.dumps([release()]).encode()), patch.object(u, 'token', return_value=''):
            self.assertEqual(u.check()['status'], 'current')
        with patch.object(u, 'request', side_effect=OSError()), patch.object(u, 'token', return_value=''):
            self.assertEqual(u.check()['status'], 'network')

    def test_pending_newest_and_stable_channel(self):
        r=release('0.1.10-m1-rc.9'); r['assets']=[]
        with patch.object(u, 'installed_version', return_value=CURRENT), patch.object(u, 'request', return_value=json.dumps([release(),r]).encode()), patch.object(u,'token',return_value=''):
            result=u.check()
            self.assertEqual(result['status'],'pending')
            self.assertEqual(result['version'],'0.1.10-m1-rc.9')
            self.assertNotIn('sha256',result)
            self.assertEqual(u.prepare(NEXT,'x')['status'],'pending')
        self.assertIsNone(u.candidate([release('0.2.0-m1-rc.1')],'0.1.7'))
        self.assertIsNotNone(u.candidate([release('0.2.0')],'0.1.7'))
        r=release();r['assets'][0]['digest']=123
        self.assertIsNone(u.candidate([r],CURRENT))
    def test_http_states(self):
        from urllib.error import HTTPError
        for code,headers,status in [(404,{},'auth'),(403,{'X-RateLimit-Remaining':'0'},'rate'),(429,{},'rate'),(500,{},'network')]:
            with patch.object(u,'request',side_effect=HTTPError(u.API,code,'',headers,None)),patch.object(u,'token',return_value=''):
                self.assertEqual(u.check()['status'],status)

    def test_verified_tls_context_ignores_invalid_ca_environment(self):
        import ssl
        with patch.dict(os.environ, {'SSL_CERT_FILE': '/nonexistent/ca.pem', 'SSL_CERT_DIR': '/nonexistent'}):
            context = u.verified_https_context()
            self.assertEqual(context.verify_mode, ssl.CERT_REQUIRED)
            self.assertTrue(context.check_hostname)
            self.assertGreater(context.cert_store_stats()['x509_ca'], 0)
            self.assertEqual(os.environ['SSL_CERT_FILE'], '/nonexistent/ca.pem')

    def test_network_error_codes(self):
        import ssl, socket, errno
        from urllib.error import URLError
        for error, status in [
            (ssl.SSLCertVerificationError(1, 'dummy'), 'net_cert'),
            (ssl.SSLError(1, 'dummy'), 'net_tls'),
            (socket.gaierror(-2, 'dummy'), 'net_dns'),
            (TimeoutError(), 'net_timeout'),
            (OSError(errno.ENETUNREACH, 'dummy'), 'net_connect'),
        ]:
            self.assertEqual(u.network_failure(URLError(error)), status)
            self.assertEqual(u.network_failure(error), status)
