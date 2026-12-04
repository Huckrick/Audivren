# Audivren 源码审计与分阶段重构评审稿

2026-12-02 · 基线 `45de87106ff4d014868d12edd20ae125244de220` · 分支 `refactor/ecosystem-audit-hardening` · 审计时状态：待负责人评估

**实施更新（2026-12-02）**　负责人随后授权执行五个批次并选择 MIT。下文保留修复前的复现、对照及评审意见。改后数值、保留的技术取舍与验收范围见 [开发日志](../DEV_LOG.md) 和 [模拟验证记录](../reports/audit-2026-12-02.json)。

**建议先修事件执行、试听和对外接入。** 现有架构能独立构建轻量 Web 包、管理 Bank 与 PCM、在 Rust 端完成媒体质检。发现的主要问题集中在同一条产品规则被多个消费者各自解释，以及普通开发者实际使用的入口没有纳入现有验证。直接用 Howler、Kira 或其他引擎替换底层，仍会留下这些问题。

## 1. 本次审计边界与回滚基线

开始时 Git 工作树干净。当前提交包含上一轮生态加固，以及随后新增的 Godot 插件、CLI、Showcase、Profiler、Electron 模板和即时试听。旧标签 `baseline/pre-ecosystem-audit-2026-12-01` 在 WP06 的早期版本；新一轮回滚应使用上面的完整提交。本轮在 HEAD 的临时副本中构建、修改测试输入并做差分，仓库只增加本评审稿和开发日志。不改变工程格式、源码、依赖或负责人门禁。

审查主线覆盖 Studio 编辑、试听、保存与构建、Rust 工程校验及媒体工具、Core 执行与资源台账、Web 后端、SDK/示例到 Godot 的接入、发布说明与依赖证据。下文明确区分控制层复现、实机引擎的 headless 行为、静态源码判断和仍需验证的端到端行为。未做逐行正确性证明、全平台听测或所有候选的运行性能排名。

## 2. 已复现的问题

| 优先级与入口 | 最小输入与实际结果 | 根因与处理位置 |
|---|---|---|
| P0 · 官网 Showcase 与 SDK 快速入门 | 在干净副本重建 Showcase，用真实 FetchAssetProvider 和产物跑初始化的同一调用。原 token 得到 `LOAD_FAILED`，发起 **0** 个请求；换完整 token 得到 manifest 和 Bank 两次读取，产物通过 Core 校验。把快速入门第一段 TS 原样提取，用仓库 strict 配置检查，报 **3** 个类型错误。 | `examples/showcase/main.js:122`、`docs/SDK_QUICKSTART.md` 传入的 token 缺 `subscribe`；快速入门还用字符串 Speed、Surface 作为只接收数字 ID 的选项键。示例打包脚本手写 manifest，打包成功覆盖不到初始化。应在外部消费者样例里运行发布文档代码。 |
| P0 · 已导出游戏的随机容器 | 同一固定种子、同一三素材随机容器，关闭防重复。直接触发六次得到 102、103、103、103、102、101；在 play 前接一个同步 `setState` 的结束端口，六次都是 102，每次结束随机数状态都回到 123456789。 | `packages/runtime-core/src/event-engine.ts:144` 开外层事务；即时下游在 `:232` 再开事务、在 `:242` 提交，返回后 `:183` 又提交旧状态。影响抽样及可重复回放。修复应覆盖同次调用的多分支、真正延迟的分支、失败回滚与 Sequence 作用域。 |
| P0 · Studio 即时试听与导出语义 | 两个素材 A/B，权重 [1,0]、开启防重复，连续触发四次。调用真实 `Audition.previewSound` 的选择逻辑，记录声源请求得到 **A B A B**；生产 `SoundSelector` 得到 **A A A A**。另一个事件设 40 ms 后切 State，触发即暂停，回调仍在音频上下文标记为 suspended 时写入 State。两项均是控制层探针，未对模拟声卡做听感推断。 | `apps/studio-ui/src/player.ts:567` 重写容器/RTPC，`:680` 过滤后会均匀抽取仅剩的零权重项；`:831` 用页面定时器，`:1179` 暂停时未冻结它。产品要求的空格即播可以保留，事件选择、时钟、增益与实例状态应共用 Core。 |
| P1 · Electron 离线模板 | 模板启动地址为 `audivren://app/index.html`，Showcase 据此生成资源根。将 `audivren://app/` 传给真实 `FetchAssetProvider`，构造时即抛 `TypeError: Invalid asset root`；同一入口接受 HTTPS 根。此探针复现了协议冲突，未运行 Electron 安装包。 | `examples/desktop-electron/main.mjs:61` 与 `packages/host-web/src/asset-url.ts:1` 约定不同。为桌面壳提供限定来源的 AssetProvider 或等效适配，保留公网上的协议校验；用同一编译产物做离线冒烟。 |
| P0 · 给 Coding Agent 的素材权利结论 | 用同一份可构建的 Kenney 测试工程，仅在临时副本把许可记录的 `rights` 改为 `prohibited`，保留 ID。结构校验通过；`audivren audit` 退出 **0**，报 0 错误、0 警告；Compiler 退出 **1**，报 `LICENSE_NOT_REDISTRIBUTABLE`。这是对合成权利状态的测试。 | `scripts/audivren-cli.mjs:156` 从引用的名字猜授权，`crates/compiler/src/lib.rs:430` 查询正式许可记录。发布构建已拦住该样例，CLI 会给出错误的交付前判断。使用相同的结构化权利字段和可达范围，把其他提示单列。 |
| P1 · Bank 预算误阻断 | 同一工程的 scene Bank 预算设为 **40,000 B**。CLI 报占用 **83,160 B**、退出 **2**；真实 PCM 构建成功，Compiler 的该 Bank 驻留估算为 **36,048 B**。 | `scripts/audivren-cli.mjs:119` 汇总源帧下的 resident + on-demand；`crates/compiler/src/lib.rs:608` 按目标采样率、去重及余量计 resident。Studio 还在 `apps/studio-ui/src/model.ts:1149` 实现自己的闭包/估算。区分自身 Bank 驻留、连同依赖的场景驻留、按需全部准备的峰值，给每个数标明口径。 |
| P0 · Godot 的命名和成功返回 | 在本机 Godot **4.7.2** headless、Dummy 音频驱动加载实际 Rust 编译产物。initialize 返回 0；`load_bank("common")` 返回 **33**；此时没有已载入 Bank，`post_event("ui.confirm")` 仍返回实例 **1**；按实际数字 ID 15 加载返回 0。 | Compiler 输出 `name: common`、`url: banks/15.json`；`adapters/godot/addons/audivren/audivren_runtime.gd:106` 按 URL 文件名建立名字索引，`:290` 从全局事件表取事件，没有检查所属 Bank。支持宣称需限定平台、版本、已验证功能。 |

**复现条件。** CLI 两例以 `scripts/compiler-check.mjs` 的三条合法录音工程为起点；预算例使用 PCM，权利例仅改变已有许可记录。Core 随机例沿用 `tests/conformance/event-engine.test.ts` 的 setup 和 305 号事件，种子 123456789，两个动作以 `after: {index: 0, on: "end"}` 连接，每次结束声部后再发事件。Studio 差分仅替换终端播放设备和输出记录器，保留两个实际选择器；暂停例以页面定时器驱动，采集 `onSyncChange`。Showcase 对照用离线文件响应模拟静态传输，以调用计数区分初始化失败和文件缺失。Godot 探针用刚生成的数字文件名；并未把该次 Dummy 运行计作媒体导入或可听播放通过。

## 3. 耦合分布与尚未实测的风险

| 模块边界 | 源码证据与判断 | 建议 |
|---|---|---|
| contracts / Core / backend-web / host-web / adapter-three | 六包依赖方向和无 DOM Core 的静态检查通过。资源管理器有解码前预留、准备租约、活动引用及并发测试。无证据支持整体替换。 | 保留宿主注入与独立入口；给 Core 内部事务加反例；仅在有复现或基准差异时动资源算法。 |
| Studio / 导出 Runtime | `App.tsx` 共 4,793 行，控制保存、构建、准备、试听和监视器。更重要的是 `player.ts` 独立解释 Event DAG、Bus、State、RTPC、随机及暂停。普通试听 64 项 PCM 缓存按条数限制，多个叶子会并行读取，完成后再判断试听是否过期；缓存字节上限与同素材在途合并没有沿用正式资源管理器。 | 先进行行为差分，再按调用边界拆分。模型编辑可保留 Command/Undo。源素材 A/B 仍能直放；Sound/Event 走共享执行。源码母版、编译后媒体各自使用适配器。测快速连按与切工程时的迟到结果、缓存字节和首声时间。 |
| Core 图执行 | `packages/runtime-core/src/event-engine.ts:154` 每次 post 都建父边及可达集合，遍历时重复扫描动作；`:199` 触发下游时再次扫描实例图。简单图基准不能说明大型蓝图开销。 | 单独测 1/16/64/协议上限动作图后，再考虑在读取已校验 IR 时缓存邻接与拓扑；动态状态、剩余延时和 Voice 仍属于实例。 |
| Media / 音质 | Rust 已复用 hound、claxon、Opus 工具和 ebur128。长音乐有独立 Web Media 入口。Studio 直接媒体预览另用 `new Audio`，播放 reject 时移出集合并通知界面，未传播失败；分支等待结束的逻辑要测。离线 QC 的 `measure_ebu_r128` 有退回 sample peak 的路径，报告应能区分测量方式。 | 保留已有编码链、分档和普通循环；加拒播、恢复、A/B 电平、True Peak 不可测情形。没有新输入格式需求时，延后多格式解码替换。 |
| Godot Web / Native | Web 桥期待 `window.__audivrenInit`、`window.__audivren`；版本库中只查见调用方。初始化和 load 不等待 JS 的 Result，post 返回本地编号，stop_instance 查本地表。Native 另有独立 GDScript 图执行、池化和混音。Godot README 把带 Media 的 3D 入口写作 ≤20 KiB，当前实测 30,113 B gzip。 | 分开列 Web 桥、原生插件的能力与实测版本。Web 用异步结果及真实句柄映射；原生先验 Bank、事件结束、共享 PCM/Voice 和不支持能力的报错，再决定是否扩大维护面。 |
| Tauri / 发布 / 文档 | `apps/studio-tauri/tauri.conf.json` 关闭 bundle，当前 `resolve_runtime_roots` 仍有编译机器源码目录回退；拖放接口对最大 256 MiB 文件会在 JS 中展开为数字数组，实际峰值与交互卡顿尚未测。根 LICENSE 为 UNRELEASED / PROPRIETARY，根包为 UNLICENSED，SDK 文档已称 open-source；历史规格 §14、架构页、阶段配置与新交付状态也有差异。 | 公开前选明确的项目代码许可证并统一分发文字、第三方声明及样例素材范围。离开源码树独立运行安装包并验证工具/资源、拖入大文件、退出清理。新包与既有实验按证据更新状态。 |

## 4. 开源候选的模块级比较

以现有实现 30%、成熟开源 70% 作为审查起点。采信次序是能在等价输入上重现的行为、能读到的实现和测试、最后才是文档宣称。没有对候选在不同机器或完全不同入口的跑分做排名。表中的版本是本次实际阅读的 tag 或提交，工作树包版本与已经发行的最新版可能不同。源码链接固定到对应 revision；许可列为主体或相应 crate，不能代替对实际分发的依赖、后端和素材的逐项许可核查。

| 候选 | 阅读版本 | 主体许可证 | 源码判断与选型 |
|---|---|---|---|
| Sound Bakery | v0.3.0 | MIT | 节点实例有独立状态机，适合对照作者对象和播放实例的所有权。C++ 对象及桌面依赖不随 Web 端引入。 [源码](https://github.com/james-e-kelly/sound-bakery/blob/v0.3.0/src/sound_bakery/voice/node_instance.cpp) |
| Chirp | 0.2.0 · afb37ec | MIT | 实例保存播放头、实际声部与虚拟化状态，适合评估原生 Godot 的暂停和清理。先用相同事件跑结果对照。 [源码](https://github.com/Reshiramoo/chirp/blob/afb37ec83c74af4a451a42123d89a79538c747c3/addons/chirp/runtime/chirp_event_instance.gd) |
| PFA Engine for Godot | v0.11.11 | MIT | Bank loader 检查头、区间及重叠，失败有返回值。借鉴加载事务和跨宿主 fixture，保留 Audivren 的静态 JSON。 [源码](https://github.com/pitchfoxaudio/pfa-engine-godot/blob/v0.11.11/addons/pfa_engine/pfa_bank_loader.gd) |
| Audio Nodes | 0.1.0 · 8e438fc | MIT | AudioWorklet 调用 WASM 处理器，图传播有单测。主要参考编辑图与执行图的边界；现有产品不需要整套合成器。 [源码](https://github.com/jonothanhunt/audio-nodes/blob/8e438fcbd2b4b062cb777f812fc9515a44b97c00/core-audio/worklet/audio-engine-processor.ts) |
| RaMOD | 0.1.1 · 8f84dde | GPL-3.0-or-later | 有独立 runtime Bank/事件结构与 Bevy 模块。依项目现行准入规则仅做行为对照，任何源码复制另行决策。 [源码](https://github.com/SimonTek27/RaMOD/blob/8f84dde37771022da83e88183ce5c49a5c9ec374/runtime/src/bank.rs) |
| KibAudio | 0.1.0 · 691980f | MIT OR Apache-2.0 | engine.rs 以 Bevy 管理 Kira 句柄，区分抢占和参数更新的淡变。可借鉴句柄模型；Bevy/Kira 不进入 Web 包。[源码](https://github.com/SighFyi/kibaudio/blob/691980f1a12d6c3191f1cb63116f513413ab8ae6/src/engine.rs) |
| Firewheel | 0.15.0 · 964455d | MIT OR Apache-2.0 | 图编译器把节点关系编成调度计划。可在基准证明复杂图有成本时借鉴预计算；当前无须引入 Rust 音频图。 [源码](https://github.com/BillyDM/Firewheel/blob/964455da1bcf067cd353f155dc628234ee7e8819/crates/firewheel-graph/src/graph/compiler/schedule.rs) |
| Kira | v0.12.6 | MIT OR Apache-2.0 | 区分 SoundData、声音句柄和后端，Streaming 类型受非 wasm32 条件限制。保留 Audivren 可选 Media 路径。 [源码](https://github.com/tesselode/kira/blob/v0.12.6/crates/kira/src/sound.rs) |
| Rodio | 工作树 0.22.2 · 685e057 | MIT OR Apache-2.0 | 混音器使用拉取式 Source，通道实现按 feature 选择。适用原生播放器问题，对当前 Studio/Web 语义分歧帮助小。 [源码](https://github.com/RustAudio/rodio/blob/685e05765c2aff8fbb51e32cda5b18428d09ffbe/src/mixer.rs) |
| CPAL | v0.18.2 | Apache-2.0 | WebAudio 后端有 atomics 条件编译，AudioWorklet 还有另一条实现。评估应指定具体后端与特性，暂不增加设备 I/O 层。 [源码](https://github.com/RustAudio/cpal/blob/v0.18.2/src/host/webaudio/mod.rs) |
| Symphonia | v0.6.1 | MPL-2.0 | 格式探测与具体 demuxer 分离，仓库提供按容器的 fuzz 目标。出现当前 WAV/FLAC 工具链覆盖不了的母版后，再做纯离线 PoC。 [源码](https://github.com/pdeljanov/Symphonia/blob/v0.6.1/symphonia-core/src/formats/probe.rs) |
| AudioNimbus | 0.18.0 | MIT OR Apache-2.0 | 双耳效果封装 audionimbus-sys，另有原生链接选项。当前无需为浏览器 Panner 引入 Steam Audio 二进制。 [源码](https://github.com/MaxenceMaire/audionimbus/blob/0.18.0/audionimbus/src/effect/binaural.rs) |
| Howler.js | v2.2.4 | MIT | 手势解锁和卸载后的迟到回调可作为真机用例。v2.2.4 修复 #1508；不把整库叠在已有 Web Audio 后端。 [源码](https://github.com/goldfire/howler.js/blob/v2.2.4/src/howler.core.js) |
| PixiJS Sound | v6.0.3 | MIT | WebAudioInstance 独立持有声源与播放状态，同时依赖 Pixi 的 EventEmitter/Ticker。参考实例清理，避免让宿主依赖渗入 Core。 [源码](https://github.com/pixijs/sound/blob/v6.0.3/src/webaudio/WebAudioInstance.ts) |
| Phaser | v4.2.1 | MIT | 声音管理器与游戏生命周期连接。用后台切换、主动暂停、返回前台做对照；页面生命周期归 host-web。 [源码](https://github.com/phaserjs/phaser/blob/v4.2.1/src/sound/webaudio/WebAudioSoundManager.js) |
| Tone.js | 标签 15.1.22 | MIT | Param 维护时间线，能取给定时点的值再更改斜坡。参考离线渲染测试；其 Param.test.ts 也含跳过的用例，仍须自测。 [源码](https://github.com/Tonejs/Tone.js/blob/15.1.22/Tone/core/context/Param.ts) |
| SoLoud | RELEASE_20200207 | Zlib（主体） | voiceops 独立处理 pause、pan、volume 和 stop。只在需要提升物理声部调度时比较；第三方音源与后端有各自许可。 [源码](https://github.com/jarikomppa/soloud/blob/RELEASE_20200207/src/core/soloud_core_voiceops.cpp) |

上轮报告把 RaMOD 标为无法核实，此次读取了真实仓库、Cargo.toml、LICENSE 与 runtime/src/bank.rs。Sound Bakery 的抽样版本是 v0.3.0，Symphonia 是 v0.6.1。Howler 的卸载回调有真实 issue 和修复 release，Tone 的参数斜坡有测试文件可逐项对照，PFA 提供同一份导出供 Web/Godot 消费的参照。没有用 Star 数或未经核验的采用率代替质量证据。[Howler #1508](https://github.com/goldfire/howler.js/issues/1508) · [Howler release](https://github.com/goldfire/howler.js/releases/tag/v2.2.4) · [Tone 测试](https://github.com/Tonejs/Tone.js/blob/15.1.22/Tone/core/context/Param.test.ts) · [PFA 的产物与兼容说明](https://github.com/pitchfoxaudio/pfa-engine-godot/tree/v0.11.11)

商业参照采用公开工作流。Wwise Soundcaster 的 Game Syncs、FMOD 事件试听可用于设计测试步骤；byProd 公布 beta 使用与署名条款；PFA 的 MIT 依据来自运行时仓库，单独的 Studio 产品按其自身条款看待。本轮没有复制商业源码，也没有引入任何候选依赖。未来若选定复制或移植的文件，应记录版本、授权原文、版权/NOTICE、实际改动与分发位置；现有第三方声明中已有算法借鉴条目，应顺便补齐对应版本及文件映射。[Wwise 公开指南](https://www.audiokinetic.com/files/?get=2015.1.9_5624%2FWwise_UserGuide_en.pdf) · [FMOD 事件试听](https://fmod.com/docs/studio/authoring-events.html) · [byProd 条款](https://www.byprod.io/) · [PFA 运行时许可证](https://github.com/pitchfoxaudio/pfa-engine-godot/blob/v0.11.11/LICENSE)

## 5. 建议实施顺序

| 批次 | 改动范围与独立回滚单位 | 验收后再推进 |
|---|---|---|
| 1 · 入口与行为基线 | 将上述差分输入固化为 fixture。修复 Showcase / SDK token、选项 ID 和初始化失败重试。把快速入门编入类型检查，示例使用与对外导出一致的 manifest/Bank；单独提交。 | 全新消费者可按指南准备 Bank、触发声音、停止/释放；同一用例覆盖错误返回、用户手势和再次初始化。保留一份断网/200-only 的样例。 |
| 2 · 修复执行与预检 | 两个独立提交。其一修复同步分支与延迟分支的选择事务。其二为 Studio/CLI 提供 Rust 侧可调用的工程预检结果，核对权利、真正可达素材及各档预算；精确产物统计读构建报告，构建前估算单独标注。 | 每次成功抽样按预期推进随机状态，外层提交不会覆盖子分支，失败可回滚；上述许可、预算、断线子树、重采样、相同 hash 多别名、按需资源的 CI 对照通过。 |
| 3 · 统一 Studio Sound/Event 试听 | 先在隔离分支验证“编辑态事件计划 + 母版 AssetProvider + 共用 Core”。映射现有工程 UUID 与稳定 ID，缓存编辑修订号；切项目取消旧 generation。优先复用 Compiler 的 IR 投影/校验，抽出无需编码与写盘的部分。沿用空格、源 A/B、三栏和节点连线，暂留现有入口用于回归对照。 | 空格触发全量 build、编码或自动启动 Profiler 次数为 0。相同种子与时钟下，试听和导出在选择、顺序、暂停、增益、停止及清理上一致。冷/热首声、连续编辑响应、PCM 峰值与改前同机比较；不达标可单独撤回试听切换。 |
| 4 · Godot 能力分级 | 优先 Web：提供一个可运行的小导出宿主，await 初始化/加载，回传真实事件句柄、错误及 stop。Native 现有插件先修命名、Bank 加载条件和基础生命周期，独立于 Web 提交；按共同 fixture 列出已支持的子集。 | bridge 缺失、资源缺失、未知事件必须失败；载入/卸载与按名/ID 同义；被拒的 post 不产生实例；停止后活动声部、信号连接和引用回到基线，空闲池维持上限。目标 Godot 版本各有最小工程和真实导出验证。 |
| 5 · 性能与发布 | 在行为固定后分别评估图预计算、缓存限额、数据传输、生产入口缩减；只有同机基准或独立包体有收益才合并。另行统一文档/许可证、完成安装包及静态端到端验证。 | 报告原始/压缩/可选 Media 字节、目标设备 p50/p95、资源台账与证据版本；Windows/macOS 打包、真实手机、负责人听测、1h 稳定性及云部署按现有门禁单列。 |

建议本次评审先批准批次 1、2；批次 3 先批准隔离原型，得到即时试听延迟和差分结果后再合并。Godot 原生维护到哪个子集、项目采用哪份开源许可证，分别作为能力与发布决策。所有实现批次都能从本次 HEAD 分支逐项合入和回滚。旧工程、SDK 入口和蓝图交互列入回归；任何必须变更的协议都需要版本兼容或迁移用例。

## 6. 本轮验证记录

| 命令或试验 | 本轮结果 | 证明范围 |
|---|---|---|
| 仓库本地 Node 24.22.3；ESLint、生产边界检查、8 个 tsconfig 各执行 tsc | 退出 0 | 受配置覆盖的工程源码；Markdown 示例原本不在其中 |
| `node scripts/test.mjs` | 退出 0，16 个测试文件 / 116 项 | 现有 TS 契约、Core、Backend、Studio 模型等单测 |
| Cargo fmt、Clippy 全目标及 `test --workspace --locked --offline` | 均退出 0，Rust 7 compiler + 5 media + 9 project + 2 studio = 23 项 | Rust 工作区测试；Tauri 壳自身没有同等数量的 UI 测试 |
| 新导出 HEAD 的 `build.mjs`、`size.mjs` | 均退出 0。Micro 6,765 B；Standard 20,468 B；Standard-Spatial + adapter 23,747 B；Standard-Spatial-Media 30,113 B（独立入口，均 gzip） | Standard 距本轮临时 20 KiB 仅余 12 B；原发布 16/21 KiB 分别超出 4,084/2,243 B |
| `stress-wp07.mjs`、`bench-runtime.mjs` | 均退出 0；10,000 次 post/stop、200 轮 Bank 竞争，结束台账归零。32 声部、1,000 次模拟控制帧 RTPC 单次采样 p95 15.875 μs | 同机 Node 控制层与测试后端；不能外推为 HRTF 渲染、人耳延迟或浏览器物理内存 |
| 临时副本，以项目媒体 CLI 构建并检查输出 | 14 项通过：12 条 Kenney 录音 + 1 个立体声信号走 Opus，1 个 PCM Loop。检查目标元数据、有限 PCM 与电平差阈值 | 实际工具编码/参考解码；无听感结论。输入目录使用真实文件，避免将链接当成合法项目素材 |
| Godot 4.7.2 headless · macOS arm64 | 运行退出 0；按名加载和无 Bank post 的业务返回值见第 2 节。沙箱另记录无法创建默认用户数据目录、读取系统证书的告警，探针使用项目相对文件完成 | 本机原生控制路径，非正式支持版本矩阵、无 Web 导出/真实音频设备证明 |
| `browser-test.mjs --config playwright.compat.config.mjs` | 启动器退出 1，本环境拒绝监听 127.0.0.1:4173（EPERM），浏览器用例未执行 | 此轮没有新的跨浏览器通过结论；历史报告保留时间与宿主。负责人听测、真机、长测和云端状态照旧 |
