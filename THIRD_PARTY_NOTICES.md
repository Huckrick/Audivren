# 第三方声明

当前 WP00 Core/Contracts 的 Web ESM 不含第三方运行时代码。npm 工具、Rust 校验/生成工具及它们的传递依赖仍保留原许可。

完整版本、SPDX、上游与随包 LICENSE/NOTICE 的副本路径及哈希见 reports/dependencies.json；文本副本位于 docs/third-party/licenses。未随发布包附带文本的依赖在 licenseTextNotPackaged 字段单独列出，未来发行前需补齐来源与声明，不将当前开发台账标为完整发行许可批准。

许可扫描使用 pnpm licenses list 与 Cargo metadata；没有更改第三方源代码或二进制签名。Audivren 自有代码与 SDK 采用根目录 MIT 许可证。随附音频、字体、参考工程和第三方软件继续遵循各自的授权。浏览器、Node/Rust 工具链、Playwright 随带 FFmpeg 不随 Web 产物或此仓库分发。

## M0 媒体与场景补充

three 0.187.0（MIT）只用于真实场景宿主，静态示例随带 THREE-LICENSE.txt。官方 Opus/libogg/libopusenc/opusfile/opus-tools 使用其 BSD 许可，源码哈希固定；Rust hound/claxon 使用 Apache-2.0，sha2 采用 MIT 或 Apache-2.0 许可分支。工具链保留原文通知和作者信息，详见 tools/media/licenses 与统一依赖/SBOM 报告；不进入 Web Runtime。

Kenney 的 12 条原始 UI WAV 采用 CC0-1.0，原始 readme 与逐文件来源/哈希位于 tests/audio-golden/kenney；音乐母版来源/许可与哈希位于 tests/audio-golden/music-source.lock.json。保留作者署名便于追溯。自制信号不冒充真实音乐或第三方录音。

opus-tools 归档的 COPYING 另含 opusinfo 的 GPL 文本；最终构建排除这个组件及无关 opusrtp，只安装 BSD 的 opusenc/opusdec。原许可全文不删改，实际所用组件与归档中未使用组件在依赖报告分别注明。

WP03B Wrangler4.169.1（MIT OR Apache-2.0）及 workerd1.20261127.1（Apache-2.0）仅在开发环境使用，不随静态包分发。未使用 Images 的 sharp/libvips 分支已由依赖图排除；完整版本和尚未随包提供全文的项仍在报告明确列出。CC0音乐页面附 credits.json 和母版来源，20秒对照片段从同一无损源帧裁剪后编码。

## 2026-12-01 开源生态审计与底层加固补充

### 新增离线 Rust 依赖（不进入 Web Runtime，Web Runtime 仍为 0 第三方运行时依赖）

- `ebur128` 0.1.11（MIT，上游：`https://github.com/sdroege/ebur128`，许可证副本位于 `docs/third-party/licenses/cargo/ebur128-0.1.11/LICENSE`）：仅用于 `crates/media` 离线媒体质量检测（ITU-R BS.1770-4 / EBU R128 响度与 4× 过采样真峰值测量）。
- 传递依赖：`bitflags` 1.3.2（MIT/Apache-2.0）、`dasp_frame` 0.11.0（MIT OR Apache-2.0）、`dasp_sample` 0.11.0（MIT OR Apache-2.0）。注：`dasp_frame` / `dasp_sample` 的 crates.io 发布包未附带独立 LICENSE 文本。本轮已从发布包所记 Git 提交补入 MIT 原文，并记录来源与哈希。
- Studio 桌面与 UI 依赖（`react` 19.3.1、`react-dom` 19.3.1、`@tauri-apps/api` 2.13.0、`tauri` 2.x、`rfd` 等，均为 MIT / Apache-2.0 兼容许可）：仅用于本地可视化编辑端与桌面壳，绝不进入 Web Runtime 产物。
- **MiSans、MiSans TC 4.009 与 MiSans Latin 4.007**（`LicenseRef-MiSans`）：字体版权归 Beijing Xiaomi Mobile Software Co., Ltd.，用于 Studio 界面。原版 WOFF2、版权声明与协议随 Studio 内嵌分发。[版权声明](apps/studio-ui/fonts/MiSans-Copyright.txt) · [许可协议](apps/studio-ui/fonts/MiSans-License.pdf) · [锁定来源与 SHA-256](apps/studio-ui/fonts/sources.json)。

### 借鉴与移植的开源算法及工程模式署名（MIT 许可，零专有代码）

本次底层重构参考并移植了以下成熟 MIT 开源项目的公开工程实践（均已保留适用许可与出处说明；商业产品仅研究公开文档与工作流语义，未复制任何专有源码）：

- **Howler.js**（MIT，Copyright © James Simpson / GoldFire Studios）：Web Audio iOS 1 帧静音缓冲解锁与 `interrupted` 恢复模式（`packages/backend-web/src/web-audio.ts`）。
- **Tone.js**（MIT，Copyright © Yotam Mann）：`AudioParam.cancelAndHoldAtTime` 特性探测与背靠背斜坡防爆音平滑回退算法（`packages/backend-web/src/gain.ts`、`packages/backend-web/src/filters.ts`）。
- **Phaser**（MIT，v4.2.1 声明为 Copyright (c) 2026 Richard Davey, Phaser Studio Inc.）：页面可见性生命周期 `attachPageLifecycle` 中系统暂停与用户主动暂停的状态隔离模式（`packages/host-web/src/lifecycle.ts`）。
- **PixiJS Sound**（MIT，Copyright © PixiJS / Matt Karl）：浏览器音频兼容性边界与实时停音短淡出防爆音模式（`packages/backend-web/src/web-audio.ts`）。

以上四个历史参考项目的对应版本、上游路径、版权及许可全文收录于 [运行时许可原文](docs/third-party/RUNTIME_NOTICES.txt)，随 SDK、静态导出和本地桌面包提供。2026-12-02 的维护批次没有新增第三方运行依赖。
