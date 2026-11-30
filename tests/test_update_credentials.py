import base64
import os
from pathlib import Path
import stat
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from py_modules import update_credentials as c
from py_modules import plugin_updates as u

FAKE='github_pat_'+'a'*82

class CredentialTests(unittest.TestCase):
    def test_actual_encrypted_roundtrip_one_time_and_permissions(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ,{'DECKY_USER_HOME':directory}), patch.object(c,'credential_path',return_value=Path(directory)/'.config/deckfloat/github-token'), patch.object(c,'request',return_value=b'[]') as req:
            session=c.CredentialSession()
            challenge=session.begin()
            self.assertEqual(challenge['status'],'ready')
            with tempfile.NamedTemporaryFile() as pub:
                pub.write(base64.b64decode(challenge['publicKey'])); pub.flush()
                ciphertext=c.openssl(['pkeyutl','-encrypt','-pubin','-keyform','DER','-inkey',pub.name,'-pkeyopt','rsa_padding_mode:oaep','-pkeyopt','rsa_oaep_md:sha256','-pkeyopt','rsa_mgf1_md:sha256'],FAKE.encode())
            encrypted=base64.b64encode(ciphertext).decode()
            self.assertNotIn(FAKE,encrypted)
            self.assertEqual(session.save(challenge['id'],encrypted)['status'],'saved')
            req.assert_called_once_with(c.API+'/releases?per_page=1',FAKE)
            path=c.credential_path()
            self.assertEqual(stat.S_IMODE(path.stat().st_mode),0o600)
            self.assertEqual(u.token(),FAKE)
            self.assertEqual(session.save(challenge['id'],encrypted)['status'],'expired')
            self.assertEqual(session.clear()['status'],'removed')
            self.assertFalse(path.exists())

    def test_reject_invalid_and_preserve_old_on_network_failure(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(c,'credential_path',return_value=Path(directory)/'github-token'), patch.object(c,'request',side_effect=OSError()):
            path=c.credential_path(); path.write_text('old')
            self.assertEqual(c.save_token('invalid')['status'],'format')
            self.assertNotEqual(c.save_token(FAKE)['status'],'saved')
            self.assertEqual(path.read_text(),'old')
            session=c.CredentialSession()
            self.assertEqual(session.save('bogus','bad')['status'],'expired')

    def test_system_openssl_does_not_inherit_frozen_libraries(self):
        polluted = {'LD_LIBRARY_PATH': '/tmp/_MEItest', 'LD_LIBRARY_PATH_ORIG': '/tmp/old',
                    'LD_PRELOAD': '/tmp/poison.so', 'OPENSSL_CONF': '/nonexistent',
                    'OPENSSL_MODULES': '/tmp/_MEItest', 'OPENSSL_ENGINES': '/tmp/_MEItest'}
        with patch.dict(os.environ, polluted):
            original = subprocess.run
            with patch.object(c.subprocess, 'run', wraps=original) as run:
                self.assertIn(b'OpenSSL', c.openssl(['version']))
                for name in polluted:
                    self.assertNotIn(name, run.call_args.kwargs['env'])
                    self.assertEqual(os.environ[name], polluted[name])

    def test_challenge_failure_codes(self):
        session = c.CredentialSession()
        with patch.object(c, 'credential_path', side_effect=ValueError()):
            self.assertEqual(session.begin(), {'status':'environment'})
        with patch.object(c, 'credential_path', return_value=Path('/tmp/test-token')):
            for error, status in [(FileNotFoundError(), 'openssl_missing'),
                                  (subprocess.TimeoutExpired('openssl', 12), 'openssl_timeout'),
                                  (subprocess.CalledProcessError(1, 'openssl'), 'openssl_keygen')]:
                with patch.object(c, 'openssl', side_effect=error):
                    self.assertEqual(session.begin(), {'status':status})
                    self.assertIsNone(session.pending)

    def test_network_failures_preserve_existing_token(self):
        import ssl, socket
        from urllib.error import URLError
        with tempfile.TemporaryDirectory() as directory, patch.object(c, 'credential_path', return_value=Path(directory)/'github-token'):
            path = c.credential_path()
            path.write_text('old')
            for error, status in [(URLError(ssl.SSLCertVerificationError(1,'test')), 'net_cert'),
                                  (URLError(socket.gaierror(-2,'test')), 'net_dns'),
                                  (TimeoutError(), 'net_timeout')]:
                with patch.object(c, 'request', side_effect=error):
                    self.assertEqual(c.save_token(FAKE), {'status':status})
                    self.assertEqual(path.read_text(), 'old')
