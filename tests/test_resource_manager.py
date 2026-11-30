import hashlib
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import patch
from py_modules import resource_manager as r
from py_modules import decky_runtime as d

def release(version=1, size=r.FIRST_SIZE, sha=d.ARCHIVE_SHA256):
    return {'tag_name':f'language-zh-Hans-t9-v{version}','draft':False,'prerelease':False,
            'assets':[{'name':r.ASSET,'state':'uploaded','size':size,'digest':'sha256:'+sha}]}

def make_archive(path, extra=None):
    with tarfile.open(path,'w:gz') as tar:
        for name in d._REQUIRED:
            data=b'fixture'
            info=tarfile.TarInfo('t9-runtime/'+name);info.size=len(data)
            tar.addfile(info,io.BytesIO(data))
        if extra:
            info=tarfile.TarInfo(extra);info.size=1;tar.addfile(info,io.BytesIO(b'x'))
    return {'version':2,'size':path.stat().st_size,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()}

class Resources(unittest.TestCase):
    def test_catalog(self):
        self.assertEqual(r.choices([release()])[0]['version'],1)
        self.assertEqual(r.choices([release(size=1)]),[])
        self.assertEqual(r.choices([release(1,sha='a'*64)]),[])
        bad=release();bad['tag_name']='v0.1.13-m1-rc.12'
        self.assertEqual(r.choices([bad]),[])
        with patch.object(r,'request',return_value=json.dumps([release(),release(2,100,'a'*64)]).encode()):
            self.assertEqual(r.latest()['version'],2)
    def test_install_update_remove_preserve_learning(self):
        with tempfile.TemporaryDirectory() as root:
            base=Path(root); runtime=base/'t9-runtime'; learning=base/'t9-learning-rc2'
            learning.mkdir(); (learning/'user.db').write_text('keep')
            archive=base/'asset.tar.gz'; offer=make_archive(archive)
            self.assertEqual(r.local(runtime)['local'],'missing')
            self.assertEqual(r.install_archive(archive,runtime,offer),'installed')
            self.assertEqual(r.local(runtime)['version'],2)
            self.assertEqual(r.install_archive(archive,runtime,{**offer,'sha256':'b'*64}),'checksum')
            self.assertEqual(r.local(runtime)['version'],2)
            offer['version']=3
            self.assertEqual(r.install_archive(archive,runtime,offer),'installed')
            self.assertEqual(r.local(runtime)['version'],3)
            self.assertEqual(r.remove(runtime),'removed')
            self.assertEqual((learning/'user.db').read_text(),'keep')
    def test_path_traversal_and_recovery(self):
        with tempfile.TemporaryDirectory() as root:
            base=Path(root); runtime=base/'t9-runtime'; archive=base/'asset.tar.gz'
            offer=make_archive(archive,'t9-runtime/../escape')
            self.assertEqual(r.install_archive(archive,runtime,offer),'invalid')
            self.assertFalse((base/'escape').exists())
            offer=make_archive(archive)
            self.assertEqual(r.install_archive(archive,runtime,offer),'installed')
            runtime.rename(base/'.df-runtime-previous')
            r.recover(runtime)
            self.assertEqual(r.local(runtime)['version'],2)
