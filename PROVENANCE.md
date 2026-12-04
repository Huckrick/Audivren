# 来源与贡献记录

2026-11-30：用户提供前端 Demo、Word V1 历史规格及 V3.1 规划包，批准归档和 WP00 实施。迁移前后 335 个文件逐一比对 SHA-256，清单见 docs/archive-inventory.json；归档内容不作业务代码改造。历史 .work 留在本机，精选 v6 截图作为 UI 方向纳入 Git。

根 DEVELOPMENT_SPEC/AGENTS 继承 V3.1；DEV_LOG 保留原历史并追加实施记录。WP00 的工程脚本、契约、校验器、测试和文档由 Codex 根据用户批准计划实现；代码生成文件由锁定工具从同一 Schema 产生。保留用户决策与实际 Git 历史，不将所有输出笼统声明为人工原创或拥有第三方部分权利。

归档 Demo 含通用 UI 模板、第三方依赖与设计探索材料，用户提供的资料作为参考保留；不因归档而宣称已完成来源许可核验或可直接复制到发行产品。WP06 迁移组件时需逐项核查来源、许可、必要性及实际功能。

WP00 JSON fixture 为合成元数据。后续 WP01/02 自制 WAV 信号保留生成器；WP03 引入 Kenney 原始 CC0 WAV（SOURCES.json/原 readme/文件 Hash）及 Kimiko Ishizaka CC0 音乐母版来源锁。大型 FLAC 缓存忽略，不进 Git 或网页。来源标记不代替实际听测。没有客户私人素材上传或默认发布。

第三方组件版本、上游与随包许可见 reports/dependencies.json、reports/sbom.cdx.json 及 docs/third-party/licenses。工具下载使用官方来源和校验和；本机 Node 下载记录在忽略的 .tools/node-provenance.json。

The public v0.1.0 source tree omits the original design archive under `references/`. It includes the maintained implementation, its license notices, and the redistributable test fixtures.
