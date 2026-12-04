# 架构与当前边界

V3.1 唯一实施基线，已实现 Buffer、Spatial、Media、Bank、Compiler、Studio 和可选宿主集成。Studio 是 React/TS + Tauri 2；Rust 负责工程/媒体/Compiler；Core 为纯 TS；Web Audio Backend 管节点/设备；Host 管资源与生命周期；three adapter 仅翻译变换与宿主生命周期。

```mermaid
flowchart TD
  Studio[Studio UI · WP06] --> Facade[Runtime Web · WP01+]
  Facade --> Core[Runtime Core]
  Facade --> Backend[Web Audio Backend · WP01+]
  Facade --> Host[Web Host · WP01+]
  Core --> Contracts[Contracts]
  Backend --> Contracts
  Host --> Contracts
  Three[three adapter · WP02] --> Facade
  Project[Rust Project Validator] --> Schema[Draft 7 Schema]
  Schema --> Contracts
```

Core 的 BufferEngine 实现单 Buffer Event、就绪检查、实例/冷却限制、停止与物理结束追踪。Clock/Scheduler/Backend 从外部注入，无 DOM/Node/fetch/AudioContext/全局 timer。低层 CoreSession 保留为通知基础。回调经 Scheduler 排队，重复/迟到通知不复活终态。

Web facade 显式 prepare → define → post，post 不发起网络。Backend 使用原生 BufferSource → VoiceGain → category Bus → Master → UserGain → output，用户音量独立且只应用一次。实际 ended 才释放 Voice/资产活动引用；不把 stop 请求当资源已释放。自建 Context 在 dispose 时关闭，外部 Context 留给宿主关闭。FetchProvider 限定根目录、流式检查实际字节、超时与取消。

Schema 是序列化模型唯一来源，根为 AuthoringProject、RuntimeManifest、RuntimeBank。生成器在开发期提取各根的可达 definitions 后分别生成 TS 和 Rust；主源码不手写平行数据模型。Rust 使用同一可信内嵌 Schema 做 Draft 7 完整结构校验，再验证引用、图、Loop、registry、参数及构建版本；不允许外部 Schema 自动联网解析。AJV 仅在开发/浏览器测试页使用，不进入 contracts/Core 产物。

作者工程记录母版、许可证引用与 UUID；运行时数据仅记录数字 ID 和产物相对 URL。全局 uint32 命名空间，0 保留，tombstone ID 不回收。品牌配置位于 config/brand.json，协议格式不使用产品名作为识别常量。

Spatial 独立入口注入 WebSpatialAudio，Core SpatialScene 计算距离/锥形衰减，Panner 仅负责原生 equalpower/HRTF。2D 无 Panner；单 Context 单空间 owner。adapter 使用结构化 Object3D 世界矩阵，无 three import。完整接口见 docs/public/SPATIAL_M0.md。

Rust media CLI（WP03）用 hound/claxon 读取无损母版，调用本地固定官方 Opus 工具完成编码及参考解码，输出 Hash/QC 报告；短敏感 Loop 用 PCM。原生工具不进入网页，独立静态 A/B 页面使用相同 Runtime。

WP03A 的 managed 原型独立组合 Core ResourceManager/M0Banks，预算/引用/共享/取消在 Core，实际字节、Hash 和节点在 Host/Backend。它不是 WP04 正式 Compiler/Bank 实现。

WP03B 的 music 独立组合 WebMediaBackend，HTMLMediaElement → 唯一 MediaElementAudioSource → MusicGain → Music Bus → Master → UserGain；不创建 BufferEngine 或整曲 AudioBuffer。仅此可选入口带 Media DOM 实现，Micro、Spatial、managed 不捆绑该模块。静态部署 CLI 只在开发期使用；没有动态服务器、R2/KV/D1 或运行时授权调用。

WP04 Rust Compiler校验作者工程/权限/源Hash，稳定registry与所有分支可达裁剪，复用成熟编码缓存后产出固定buildId的manifest/Bank/媒体/SDK；完整staging校验后原子切换current指针。受信工具根和工程根分离。BankManager通过小型engine接口复用通用事务，M0Banks只作兼容适配。

Studio 的 Sound/Event 原始素材试听与 Standard 共享容器选择、RTPC 插值和蓝图连线计划。源素材按选中分支读取，显式 Prepare 后使用正式 Bank 与 Runtime。CLI 与 Studio 通过 Rust Compiler 预检可达性、权利记录与 Bank 驻留预算。Profiler、Godot 插件与 Electron 模板为独立集成。Native Host、精密 Streaming 与正式发布验收仍有独立门禁。

生产图由 TypeScript 无 DOM 编译、ESLint/AST 导入检查和 esbuild metafile 共同验证。测试图允许 Mock、Node、AJV 和浏览器接口。测试页单独生成至 .tools/browser-harness，不进入 dist 或生产体积统计。
