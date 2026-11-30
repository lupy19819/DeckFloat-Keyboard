# Chinese T9 runtime v1: provenance and source index

This index describes the **original** 61,741,444-byte archive, SHA-256 `5e95b6f45b86bf64b0938bce2c7fa521d1c3fd6f8c030b2b955a6f12059412d3`. Versions are transcribed from the archive's `t9-runtime/debian-manifest.txt`; notices are in `t9-runtime/licenses/`. The archive is intended for Debian 12-compatible x86-64 glibc 2.36 or newer. It contains no personal learning data according to the bundled README.

- [Rime-ice pinned source and dictionary data](https://github.com/iDvel/rime-ice/tree/927e1cf1d3eeb9bf4be85e3f684dba4dd485b6f6), GPL-3.0; archive contains the source YAML, Lua and license.
- Local schema modification removes `t9_processor`; [adaptation/build scripts](https://github.com/lupy19819/DeckFloat-Keyboard/tree/b99dbe904eacf8caaba85f4232b7153fa6deec7c/scripts) and [helper source](https://github.com/lupy19819/DeckFloat-Keyboard/blob/b99dbe904eacf8caaba85f4232b7153fa6deec7c/backend/rime_t9.c). Exact original build correspondence still requires review.
- Debian source package versions recorded in the archive (snapshot index links; availability and exact binary-to-source correspondence not independently certified):

| Source | Version / archive index |
|---|---|
| librime | [1.8.5+dfsg1-1](https://snapshot.debian.org/package/librime/1.8.5%2Bdfsg1-1/) |
| lua5.4 | [5.4.4-3+deb12u1](https://snapshot.debian.org/package/lua5.4/5.4.4-3%2Bdeb12u1/) |
| boost1.74 | [1.74.0+ds1-21](https://snapshot.debian.org/package/boost1.74/1.74.0%2Bds1-21/) |
| gcc-12 | [12.2.0-14+deb12u1](https://snapshot.debian.org/package/gcc-12/12.2.0-14%2Bdeb12u1/) |
| gflags | [2.2.2-2](https://snapshot.debian.org/package/gflags/2.2.2-2/) |
| google-glog | [0.6.0-2](https://snapshot.debian.org/package/google-glog/0.6.0-2/) |
| icu | [72.1-3+deb12u1](https://snapshot.debian.org/package/icu/72.1-3%2Bdeb12u1/) |
| leveldb | [1.23-4](https://snapshot.debian.org/package/leveldb/1.23-4/) |
| xz-utils | [5.4.1-1+deb12u1](https://snapshot.debian.org/package/xz-utils/5.4.1-1%2Bdeb12u1/) |
| marisa | [0.2.6-13](https://snapshot.debian.org/package/marisa/0.2.6-13/) |
| opencc | [1.1.6+ds1-1](https://snapshot.debian.org/package/opencc/1.1.6%2Bds1-1/) |
| snappy | [1.1.9-3](https://snapshot.debian.org/package/snappy/1.1.9-3/) |
| libunwind | [1.6.2-3](https://snapshot.debian.org/package/libunwind/1.6.2-3/) |
| yaml-cpp | [0.7.0+dfsg-8](https://snapshot.debian.org/package/yaml-cpp/0.7.0%2Bdfsg-8/) |

The archive identifies librime-plugin-lua binary version `1.8.5+dfsg1~git20230115-1` and source `librime (1.8.5+dfsg1-1)`; verify this mapping before distribution. The marisa and yaml-cpp binary rebuild suffixes are recorded separately in the archive. GPL/LGPL and other third-party notices apply; this source index alone is **not** a certification of redistribution compliance. Ensure complete corresponding source and license availability before making the binary release public. Keep the original asset unmodified.
