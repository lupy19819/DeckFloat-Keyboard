"""First-party language resource releases, separate from plugin versions."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import tarfile
if __package__:
    from .decky_runtime import ARCHIVE_SHA256, _ARCHIVE_LIMIT, _unpack, runtime_status, install_platform
    from .plugin_updates import API, request, NoRedirect, verified_https_context, network_failure
else:
    from decky_runtime import ARCHIVE_SHA256, _ARCHIVE_LIMIT, _unpack, runtime_status, install_platform
    from plugin_updates import API, request, NoRedirect, verified_https_context, network_failure

TAG = re.compile(r'language-zh-Hans-t9-v([1-9][0-9]{0,5})\Z')
ASSET = 'DeckFloat_Runtime.tar.gz'
FIRST_SIZE = 61741444
MARKER = '.deckfloat-resource.json'
HOSTS = {'release-assets.githubusercontent.com', 'objects.githubusercontent.com', 'github-releases.githubusercontent.com'}
PREFIX = 'https://github.com/lupy19819/DeckFloat-Keyboard/releases/download/'

def choices(releases):
    result = []
    if not isinstance(releases, list):
        raise ValueError('release list')
    for entry in releases:
        if not isinstance(entry, dict) or entry.get('draft') is not False or entry.get('prerelease') is True:
            continue
        tag = entry.get('tag_name')
        match = TAG.fullmatch(tag) if isinstance(tag, str) else None
        if not match:
            continue
        version = int(match.group(1))
        assets = entry.get('assets')
        if not isinstance(assets, list):
            continue
        files = [a for a in assets if isinstance(a, dict) and a.get('name') == ASSET and a.get('state') == 'uploaded']
        if len(files) != 1:
            continue
        asset = files[0]
        digest, size = asset.get('digest'), asset.get('size')
        if not isinstance(digest, str) or not re.fullmatch(r'sha256:[0-9a-f]{64}', digest) or type(size) is not int or not 0 < size <= _ARCHIVE_LIMIT:
            continue
        if version == 1 and (digest[7:] != ARCHIVE_SHA256 or size != FIRST_SIZE):
            continue
        result.append({'version':version,'sha256':digest[7:],'size':size})
    return result

def latest():
    try:
        for page in range(1, 11):
            releases = json.loads(request(API + '/releases?per_page=100&page=' + str(page)))
            offers = choices(releases)
            # Continue scanning since publication order need not match version order.
            if page == 1:
                found = []
            found.extend(offers)
            if len(releases) < 100:
                break
        return {'status':'available', **max(found, key=lambda x:x['version'])} if found else {'status':'unpublished'}
    except urllib.error.HTTPError as e:
        return {'status':'rate' if e.code in (403,429) else 'network'}
    except OSError as e:
        return {'status':network_failure(e)}
    except (ValueError, TypeError):
        return {'status':'network'}

def local(runtime):
    status = runtime_status(runtime)
    if runtime.is_symlink():
        status = 'invalid'
    version = None
    if status == 'installed':
        try:
            marker = runtime / MARKER
            if not marker.is_symlink() and marker.stat().st_size <= 512:
                data = json.loads(marker.read_text())
                value = data.get('version')
                digest = data.get('sha256')
                if type(value) is int and 1 <= value <= 999999 and isinstance(digest,str) and re.fullmatch(r'[0-9a-f]{64}',digest):
                    version = value
        except (OSError, ValueError, TypeError, AttributeError):
            pass
    return {'local':status,'version':version,'legacy':status=='installed' and version is None}

def download(offer, destination, progress):
    url = PREFIX + 'language-zh-Hans-t9-v' + str(offer['version']) + '/' + ASSET
    opener = urllib.request.build_opener(NoRedirect(), urllib.request.HTTPSHandler(context=verified_https_context()))
    headers = {'User-Agent':'DeckFloat-Keyboard'}
    deadline = time.monotonic() + 300
    try:
        try:
            response = opener.open(urllib.request.Request(url,headers=headers),timeout=30)
        except urllib.error.HTTPError as e:
            if e.code not in (301,302,303,307,308):
                raise
            target = urllib.parse.urlsplit(e.headers.get('Location',''))
            e.close()
            if target.scheme != 'https' or target.hostname not in HOSTS or target.username or target.password or target.port not in (None,443):
                return 'redirect'
            response = opener.open(urllib.request.Request(target.geturl(),headers=headers),timeout=30)
        digest = hashlib.sha256()
        received = 0
        with response, destination.open('xb') as output:
            while True:
                if time.monotonic() > deadline:
                    return 'net_timeout'
                chunk = response.read(256*1024)
                if not chunk:
                    break
                received += len(chunk)
                if received > offer['size'] or received > _ARCHIVE_LIMIT:
                    return 'checksum'
                output.write(chunk)
                digest.update(chunk)
                progress(received,offer['size'])
        return 'ready' if received == offer['size'] and digest.hexdigest() == offer['sha256'] else 'checksum'
    except urllib.error.HTTPError:
        return 'network'
    except OSError as e:
        return network_failure(e)
    except (ValueError, TypeError):
        return 'invalid'

def recover(runtime):
    backup = runtime.parent / '.df-runtime-previous'
    if backup.is_dir() and not backup.is_symlink() and not runtime.exists() and not runtime.is_symlink():
        backup.rename(runtime)

def install_archive(source, runtime, offer):
    """Verify again, prepare before replacing, rollback on rename failure."""
    try:
        recover(runtime)
        if runtime.is_symlink() or (runtime.exists() and not runtime.is_dir()):
            return 'invalid'
        backup = runtime.parent / '.df-runtime-previous'
        if backup.exists() or backup.is_symlink():
            return 'backup'
        with tempfile.TemporaryDirectory(prefix='.df-resource-stage-',dir=runtime.parent) as directory:
            stage = Path(directory)
            archive = stage / 'resource.tar.gz'
            digest = hashlib.sha256()
            total = 0
            with source.open('rb') as reader, archive.open('xb') as writer:
                while chunk := reader.read(1024*1024):
                    total += len(chunk)
                    if total > offer['size'] or total > _ARCHIVE_LIMIT:
                        return 'checksum'
                    digest.update(chunk); writer.write(chunk)
            if total != offer['size'] or digest.hexdigest() != offer['sha256']:
                return 'checksum'
            _unpack(archive,stage)
            prepared = stage / 't9-runtime'
            if runtime_status(prepared) != 'installed':
                return 'invalid'
            (prepared / MARKER).write_text(json.dumps({'version':offer['version'],'sha256':offer['sha256']}))
            old = runtime.exists()
            if old:
                runtime.rename(backup)
            try:
                prepared.rename(runtime)
            except OSError:
                if old:
                    backup.rename(runtime)
                raise
            if old:
                try:
                    shutil.rmtree(backup)
                except OSError:
                    return 'installed_backup'
        return 'installed'
    except (OSError, ValueError, tarfile.TarError):
        return 'invalid'

def remove(runtime):
    try:
        recover(runtime)
        if not runtime.exists() and not runtime.is_symlink():
            return 'missing'
        if runtime.is_symlink() or not runtime.is_dir():
            return 'invalid'
        with tempfile.TemporaryDirectory(prefix='.df-resource-remove-',dir=runtime.parent) as directory:
            target = Path(directory) / 'runtime'
            runtime.rename(target)
            # Only the engine/resource directory; never learning/private directories.
        return 'removed'
    except OSError:
        return 'invalid'
