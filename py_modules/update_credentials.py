"""One-shot encrypted credential import. Never return a token through Decky RPC."""
import base64
import json
import os
from pathlib import Path
import re
import secrets
import stat
import subprocess
import tempfile
import time
import urllib.error

try:
    from plugin_updates import API, request
except ModuleNotFoundError:
    from py_modules.plugin_updates import API, request

OPENSSL = '/usr/bin/openssl'
TOKEN = re.compile(r'github_pat_[A-Za-z0-9_]{20,179}\Z')


def credential_path():
    home = os.environ.get('DECKY_USER_HOME', '')
    if not home or not Path(home).is_absolute() or os.geteuid() == 0:
        raise ValueError('environment')
    return Path(home) / '.config/deckfloat/github-token'


def openssl(args, data=None, pass_fds=()):
    return subprocess.run([OPENSSL, *args], input=data, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, check=True, timeout=12,
                          pass_fds=pass_fds).stdout


def save_token(value):
    if not isinstance(value, str) or len(value) > 190 or not TOKEN.fullmatch(value):
        return {'status': 'format'}
    try:
        path = credential_path()
        # Verify only the fixed repository. The UI asks the user to grant Contents read-only.
        result = json.loads(request(API + '/releases?per_page=1', value))
        if not isinstance(result, list):
            return {'status': 'auth'}
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        info = path.parent.lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.geteuid() or info.st_mode & 0o077:
            return {'status': 'permissions'}
        if path.is_symlink():
            return {'status': 'permissions'}
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(mode='w', encoding='ascii', dir=path.parent, delete=False) as stream:
                temporary = Path(stream.name)
                os.fchmod(stream.fileno(), 0o600)
                stream.write(value + '\n')
                stream.flush()
                os.fsync(stream.fileno())
            temporary.replace(path)
        finally:
            if temporary is not None:
                temporary.unlink(missing_ok=True)
        return {'status': 'saved'}
    except urllib.error.HTTPError as e:
        return {'status': 'auth' if e.code in (401, 403, 404) else 'network'}
    except (urllib.error.URLError, TimeoutError):
        return {'status': 'network'}
    except (OSError, ValueError, TypeError):
        return {'status': 'unavailable'}


class CredentialSession:
    def __init__(self):
        self.pending = None

    def begin(self):
        self.pending = None
        try:
            credential_path()
            private = openssl(['genpkey', '-algorithm', 'RSA', '-pkeyopt', 'rsa_keygen_bits:2048'])
            public = openssl(['pkey', '-pubout', '-outform', 'DER'], private)
            challenge = secrets.token_hex(16)
            self.pending = (challenge, time.monotonic() + 60, private)
            return {'status': 'ready', 'id': challenge, 'publicKey': base64.b64encode(public).decode('ascii')}
        except (OSError, ValueError, subprocess.SubprocessError):
            return {'status': 'unavailable'}

    def save(self, challenge, encrypted):
        pending = self.pending
        self.pending = None  # Every challenge can be consumed at most once.
        if not pending or challenge != pending[0] or time.monotonic() > pending[1]:
            return {'status': 'expired'}
        if not isinstance(encrypted, str) or len(encrypted) != 344:
            return {'status': 'format'}
        try:
            ciphertext = base64.b64decode(encrypted, validate=True)
            if len(ciphertext) != 256:
                return {'status': 'format'}
            with tempfile.TemporaryFile() as key:
                key.write(pending[2])
                key.seek(0)
                value = openssl(['pkeyutl', '-decrypt', '-inkey', '/proc/self/fd/' + str(key.fileno()),
                                 '-pkeyopt', 'rsa_padding_mode:oaep', '-pkeyopt', 'rsa_oaep_md:sha256',
                                 '-pkeyopt', 'rsa_mgf1_md:sha256'], ciphertext, (key.fileno(),)).decode('ascii')
            return save_token(value)
        except (OSError, ValueError, subprocess.SubprocessError):
            return {'status': 'format'}

    def clear(self):
        self.pending = None
        try:
            path = credential_path()
            if path.is_symlink():
                return {'status': 'permissions'}
            path.unlink(missing_ok=True)
            return {'status': 'removed'}
        except (OSError, ValueError):
            return {'status': 'unavailable'}
