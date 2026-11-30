"""User-initiated update checks; no automatic installation or credential RPC."""
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import ssl
import socket
import errno
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import zipfile

API = 'https://api.github.com/repos/lupy19819/DeckFloat-Keyboard'
NAME = 'DeckFloat Keyboard M0'
ASSET = 'DeckFloat.zip'
LIMIT = 8 * 1024 * 1024
VERSION = re.compile(r'v?(\d+)\.(\d+)\.(\d+)(?:-m(\d+)-rc\.(\d+))?\Z')


def version_key(value):
    match = VERSION.fullmatch(value) if isinstance(value, str) else None
    if not match or len(value) > 64:
        return None
    a, b, c, m, rc = match.groups()
    return (int(a), int(b), int(c), m is None, int(m or 0), int(rc or 0))


def token():
    home = os.environ.get('DECKY_USER_HOME')
    if not home or not Path(home).is_absolute():
        return ''
    path = Path(home) / '.config/deckfloat/github-token'
    try:
        with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'r') as f:
            info = os.fstat(f.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_uid != os.geteuid() or info.st_mode & 0o077 or info.st_size > 512:
                return ''
            value = f.read(513).strip()
        return value if re.fullmatch(r'github_pat_[A-Za-z0-9_]{20,450}', value) else ''
    except (OSError, UnicodeError):
        return ''


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def verified_https_context():
    # Frozen Decky builds can inherit unusable SSL_CERT_FILE/SSL_CERT_DIR.
    # Use trusted system or packaged CA bundles explicitly, without disabling
    # certificate or hostname verification or changing global environment.
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    bundles = ['/etc/ssl/certs/ca-certificates.crt',
               '/etc/ssl/cert.pem',
               '/etc/pki/tls/certs/ca-bundle.crt']
    try:
        import certifi
        bundles.append(certifi.where())
    except (ImportError, OSError):
        pass
    loaded = False
    for bundle in dict.fromkeys(bundles):
        try:
            if Path(bundle).is_file():
                context.load_verify_locations(cafile=bundle)
                loaded = True
        except (OSError, ssl.SSLError):
            continue
    if not loaded:
        context.load_default_certs(ssl.Purpose.SERVER_AUTH)
    return context


def network_failure(error):
    # Never return raw exception text or URLs from credential requests.
    reason = error.reason if isinstance(error, urllib.error.URLError) else error
    if isinstance(reason, ssl.SSLCertVerificationError):
        return 'net_cert'
    if isinstance(reason, ssl.SSLError):
        return 'net_tls'
    if isinstance(reason, socket.gaierror):
        return 'net_dns'
    if isinstance(reason, TimeoutError):
        return 'net_timeout'
    if isinstance(reason, OSError):
        if reason.errno in (errno.ENETUNREACH, errno.EHOSTUNREACH, errno.ECONNREFUSED, errno.ECONNRESET):
            return 'net_connect'
    return 'network'


def request(url, credential='', binary=False):
    headers = {'User-Agent': 'DeckFloat-Keyboard', 'Accept': 'application/octet-stream' if binary else 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'}
    if credential:
        headers['Authorization'] = 'Bearer ' + credential
    opener = urllib.request.build_opener(NoRedirect(), urllib.request.HTTPSHandler(context=verified_https_context()))
    try:
        response = opener.open(urllib.request.Request(url, headers=headers), timeout=15)
    except urllib.error.HTTPError as e:
        if not binary or e.code not in (301, 302, 303, 307, 308):
            raise
        location = e.headers.get('Location', '')
        e.close()
        target = urllib.parse.urlsplit(location)
        if target.scheme != 'https' or target.hostname not in ('release-assets.githubusercontent.com', 'objects.githubusercontent.com', 'github-releases.githubusercontent.com') or target.username or target.password or target.port not in (None, 443):
            raise ValueError('redirect')
        # Do not forward GitHub credentials to the signed asset host.
        response = opener.open(urllib.request.Request(location, headers={'User-Agent': 'DeckFloat-Keyboard'}), timeout=30)
    with response:
        data = response.read(LIMIT + 1)
    if len(data) > LIMIT:
        raise ValueError('size')
    return data


def installed_version():
    return json.loads((Path(__file__).resolve().parents[1] / 'package.json').read_text())['version']


def release_choices(releases, current):
    current_key = version_key(current)
    if current_key is None or not isinstance(releases, list):
        raise ValueError('version')
    choices = []
    for release in releases:
        if not isinstance(release, dict) or release.get('draft') is not False:
            continue
        version = release.get('tag_name')
        key = version_key(version)
        if key is None or key <= current_key:
            continue
        preview = not key[3] or release.get('prerelease') is True
        if current_key[3] and preview:
            continue
        notes = str(release.get('body') or '')[:1500]
        # Generated full-changelog links are not useful in the quick access menu.
        notes = '\n'.join(line for line in notes.splitlines() if not line.startswith('**Full Changelog**:')).strip()
        info = {'version': version.removeprefix('v'), 'notes': notes, 'preview': preview}
        raw_assets = release.get('assets')
        assets = [a for a in raw_assets if isinstance(a, dict) and a.get('name') == ASSET and a.get('state') == 'uploaded'] if isinstance(raw_assets, list) else []
        if len(assets) == 1:
            a = assets[0]
            digest = a.get('digest')
            if isinstance(digest, str) and re.fullmatch(r'sha256:[a-f0-9]{64}', digest) and type(a.get('id')) is int and a['id'] > 0 and type(a.get('size')) is int and 0 < a['size'] <= LIMIT:
                info.update(asset=a['id'], sha256=digest[7:], size=a['size'])
        choices.append((key, info))
    return sorted(choices, key=lambda x: x[0], reverse=True)


def candidate(releases, current):
    return next((info for _, info in release_choices(releases, current) if 'sha256' in info), None)


def check():
    current = installed_version()
    try:
        releases = json.loads(request(API + '/releases?per_page=100', token()))
        choices = release_choices(releases, current)
        if not choices:
            return {'status': 'current', 'current': current}
        result = choices[0][1]
        return {'status': 'available' if 'sha256' in result else 'pending', 'current': current, **result}
    except urllib.error.HTTPError as e:
        rate = e.code == 429 or (e.code == 403 and e.headers is not None and e.headers.get('X-RateLimit-Remaining') == '0')
        return {'status': 'rate' if rate else 'auth' if e.code in (401, 403, 404) else 'network', 'current': current}
    except (OSError, ValueError, TypeError, KeyError):
        return {'status': 'network', 'current': current}


def validate_archive(path, expected):
    with zipfile.ZipFile(path) as z:
        entries = z.infolist()
        if not 0 < len(entries) <= 512 or sum(e.file_size for e in entries) > 32 * 1024 * 1024:
            raise ValueError('archive size')
        seen = set()
        for e in entries:
            p = PurePosixPath(e.filename)
            mode = e.external_attr >> 16
            if p.is_absolute() or len(p.parts) < 2 or p.parts[0] != NAME or '..' in p.parts or '\\' in e.filename or p in seen or e.flag_bits & 1 or stat.S_IFMT(mode) not in (0, stat.S_IFREG, stat.S_IFDIR):
                raise ValueError('archive entry')
            seen.add(p)
        required = ['plugin.json', 'package.json', 'main.py', 'dist/index.js']
        if any(PurePosixPath(NAME, name) not in seen for name in required) or z.testzip() is not None:
            raise ValueError('missing files')
        plugin = json.loads(z.read(NAME + '/plugin.json'))
        package = json.loads(z.read(NAME + '/package.json'))
        if plugin.get('name') != NAME or plugin.get('flags') != [] or plugin.get('api_version') != 1 or package.get('name') != 'deckfloat-keyboard' or package.get('version') != expected or 'remote_binary' in package:
            raise ValueError('identity')


def prepare(version, digest):
    # Refresh metadata and bind confirmation to the exact release and hash displayed.
    offer = check()
    if offer['status'] != 'available':
        return {'status': offer['status'] if offer['status'] in ('auth', 'network', 'rate', 'pending') else 'changed'}
    if offer['version'] != version or offer['sha256'] != digest:
        return {'status': 'changed'}
    directory = os.environ.get('DECKY_PLUGIN_RUNTIME_DIR', '')
    if not directory or not Path(directory).is_absolute() or os.geteuid() == 0:
        return {'status': 'unavailable'}
    try:
        payload = request(API + '/releases/assets/' + str(offer['asset']), token(), True)
        if len(payload) != offer['size'] or hashlib.sha256(payload).hexdigest() != digest:
            return {'status': 'checksum'}
        stage = Path(directory) / 'updates'
        stage.mkdir(mode=0o700, parents=True, exist_ok=True)
        if stage.is_symlink() or stage.stat().st_uid != os.geteuid() or stage.stat().st_mode & 0o077:
            return {'status': 'unavailable'}
        # Unique per digest: a later check cannot replace an archive awaiting Decky's dialog.
        destination = stage / (digest + '.zip')
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(dir=stage, delete=False) as f:
                temporary = Path(f.name)
                f.write(payload)
            validate_archive(temporary, version)
            temporary.replace(destination)
        finally:
            if temporary is not None:
                temporary.unlink(missing_ok=True)
        return {'status': 'ready', 'path': str(destination), 'sha256': digest, 'version': version}
    except urllib.error.HTTPError as e:
        return {'status': 'auth' if e.code in (401, 403, 404) else 'network'}
    except (urllib.error.URLError, TimeoutError):
        return {'status': 'network'}
    except (OSError, ValueError, TypeError, KeyError, zipfile.BadZipFile, RuntimeError):
        return {'status': 'invalid'}
