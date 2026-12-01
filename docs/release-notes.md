## 中文

- Rime 每页候选数从默认 5 增至 12，普通候选横栏保留滚动；展开区域短词四列排列，长词跨列，必要时纵向滚动。
- 翻页控制移至顶部候选栏，释放原底部翻页行；保留 RC21 左侧音节选择。真实词数取决于引擎结果，不填充虚假候选。
- 通过现有独立用户配置修改 menu/page_size，不替换语言包，不重置词频。
- 使用固定 v1 语言资源验证真实引擎分页与第 12 个候选选择，保留 RC22 收起及调整菜单。实际掌机视觉效果尚未验证。

## English

- Increase the Rime page size to 12; four-column short-word grid, wider spans for long candidates, compact paging in the header.
- Keep live spelling rail and existing input/layout behavior. No language resource reinstall. Verify against pinned v1 runtime in release CI.
