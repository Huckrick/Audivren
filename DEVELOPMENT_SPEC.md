# Audivren V3.1 — 产品与开发实施规格书

> 2026-12-02 负责人决策：Audivren 自有源码和 SDK 采用根目录 MIT 许可证。历史商业授权、EULA 和运行时验权设想由该决定取代。素材与第三方组件按各自授权分发。


**Astresonic | Web-first Interactive Audio Middleware | 2026-11-30 | M0 前实施基线**

状态：设计规格，未实现、未实测。Audivren 为暂定产品名，商标尚未正式清查；可替换品牌配置，不把名称硬编码进协议。本文取代 V3.0，V1.0–V3.0 仅为设计历史；V3.1 是唯一实施基线。面向 AI 编程代理及产品负责人。本文中 MUST（必须）、SHOULD（建议）、MAY（可选）分别表示强制、默认、允许；未经负责人批准不可提升后续阶段为当前任务。

## 00. AI 执行摘要（先读）

- 核心目的：为 Astresonic 官网 three.js 交互案例与音频整包业务提供高品质、小包体、易使用的音频技术。免费向独立游戏开发者开放使用；专有产品用于第三方有偿音频服务须获得对应授权，所有授权项目保留品牌署名。
- 技术主线：Tauri 2 + React/TS Studio；Rust 工程、媒体和 AOT Compiler；纯 TypeScript Runtime Core；浏览器 Web Audio Backend；独立 three.js adapter。编辑器试听与网页共享同一运行语义，不实现第二套原生解释器。
- 新增关键决策：Core 不依赖 DOM、AudioContext、fetch、Node 或 Tauri；通过小型 Backend/AssetProvider/Clock/Scheduler 契约隔离宿主。Web 游戏可通过 Tauri/Electron 随游戏打包为 EXE/APP，不需要更换运行时。Unity/Godot 原生游戏不同：需社区桥接或独立宿主，不能宣称现成支持。
- 官方只承诺经过测试的 Web、three.js 和桌面 Web 打包样例。公开 IR、SDK 类型、适配器与一致性测试；社区可独立扩展 Godot/Unity。QuickJS + Rust Web Audio 是后续技术储备，Node 绑定用于验证，不是当前依赖。
- 开源优先：成熟且许可证兼容的组件复用；不重写编码器、DSP、WebView 或 JS 引擎。运行端是否复用库取决于实际字节及能力收益，而非依赖数量。
- 部署硬约束：官网和标准 Web 产物必须可在普通 HTTPS 静态托管上运行，不需要 R2、付费对象存储、动态 Worker、专用音频服务、Range/206、跨源隔离或运行时联网授权。Cloudflare Free 是首个部署验证目标，通用静态托管及离线桌面路径仍保持。
- 音乐：P0 支持高品质普通 BGM（Media 模式及经验证的无 Range 路径）；精密流式/长音乐采样级无缝循环仍 P2。码率由实际听测决定，不将包体指标当自动降质指令。
- 执行顺序：WP00 → M0 小样及 WP03A 资源压力/WP03B 静态音乐验证 → M1 编辑器闭环 → M2 官网/桌面包 → M3 社区发布；M4 原生宿主需单独批准。每次只做一个工作包。禁止一次性生成全项目、虚构测试、提前实现所有接口或声称性能达标。

## 01. 产品范围、优先级与成功标准

| 级别 | 范围 | 完成条件 |
|---|---|---|
| P0 内部生产 | Web/HTML5、three.js、Studio、素材/事件/参数/混音/Bank/短 Loop/基础 QC、普通高品质 BGM、静态托管及宿主边界 | 不手写 JSON，完成官网真实案例的音频设计、构建、部署、退出释放 |
| P0 桌面验证 | Tauri 游戏样例，Windows EXE/安装包与 macOS APP（实机验收后方可标记） | 同一 Web Runtime 和 Bank，关闭网络后正常播放，退出释放；不将打包壳计为音频 Runtime |
| P1 社区发布 | Electron 样例、SDK、公开协议/fixture、诊断、安装包、基础 Ducking、授权及署名 | 陌生开发者按文档独立接入；完成许可及商标审查 |
| P2 按需求 | 精密 Streaming、Blend、Snapshot、VCA、广告单 HTML、Godot/Unity Web 社区桥、SoundBot/WAAPI | 独立立项，有真实需求、验收样本和维护责任 |
| 实验储备 | Node Web Audio 验证、QuickJS + Rust Web Audio Native Host；社区原生执行器 | 不进入 Web bundle；另行测量、批准后才承诺 |
| 非目标 | 官方 Unity/UE/Godot Native 全套插件、自研 DSP/编码器、完整 DAW、在线 DRM、云工程 | 不创建空壳模块假装已实现；无当前任务则不开发 |

目标用户：音频设计师使用 Studio，无需编程即可设计 Event/RTPC 等；游戏程序员通过少量 API 接入；客户获得可离线运行的音频产物。内部衡量每个案例的接入工时、构建时间、音频首包、资源内存、实际质量、故障次数。公开后衡量实际署名项目、有效业务咨询与维护工时，不以下载量代替商业验证。

## 02. 平台路线及责任边界

| 目标 | 官方路径 | 维护及交付状态 |
|---|---|---|
| 浏览器 HTML5 | ESM + Web Audio | P0 官方 |
| three.js | Web Runtime + 独立 adapter | P0 官方 |
| Tauri Web 游戏 | 完整游戏网页资源打包，系统 WebView | P0 桌面样例；实机矩阵决定支持范围 |
| Electron Web 游戏 | Chromium renderer，原 Runtime | P1 官方样例，避免重复维护游戏壳 |
| Godot/Unity Web 导出 | JavaScriptBridge / .jslib，调用同一 Web Runtime | 社区桥接，官方只维护契约 |
| 原生游戏 + WebView | 社区宿主嵌入 WebView，经异步消息控制 | 实验；可能有后台限频/IPC/音频解锁问题 |
| 原生游戏 + Node | node-web-audio-api 验证宿主 | 仅实验，不默认随游戏发行 Node |
| 原生游戏 + QuickJS/Rust | 嵌入 JS VM + Rust 音频后端 + 小型 C ABI | M4 候选，非现成功能 |
| 原生游戏 + 引擎音频系统 | 社区独立实现协议，用引擎原生音频节点 | 允许；不保证逐样本相同 |

**不可混淆**：Tauri/Electron 是把整个 Web 游戏打成桌面程序，不是把 Web Audio JS 编译成原生 DLL。Tauri 使用系统 WebView（Windows WebView2、macOS WKWebView、Linux WebKitGTK）；安装与运行依赖平台环境。Electron 携带自己的运行环境，完整安装包通常更重。两个壳的成本必须独立报告，不得宣传整个桌面游戏只有 20 KiB。

## 03. 架构及依赖方向

```text
                Studio UI (React / TS)
                 | typed IPC     | audition
       Tauri Rust Host           | same runtime
       Project / Media / Compiler / License
                 | AOT build      |
                 v                v
         Project Manifest + Banks + Media + SDK IDs
                          |
             Runtime Core (portable TypeScript)
              /        |         |         \\
      AssetProvider  Clock   Scheduler   AudioBackend
                          |
                  Web Audio Backend
                          |
             HTML5 / three.js / WebView

  Future ONLY: Node prototype -> QuickJS + Rust backend
  Community: Web bridges / independent native runtimes
```

Core 承担 Event、容器、参数、逻辑 Voice、Bank 资源引用、能力选择。Backend 承担真实节点、DSP、音频设备、实际调度与完成通知。AssetProvider 承担文件/网络读取；Clock 由后端提供音频时间；Scheduler 仅处理控制唤醒，不代替采样时钟。Adapter 只翻译引擎对象、坐标与生命周期。Studio 使用自己的试听实例，不与已发布游戏共享可变工程状态。

```text
repo/
  AGENTS.md  DEV_LOG.md  DEVELOPMENT_SPEC.md
  ARCHITECTURE.md  DEPENDENCY_POLICY.md  PROVENANCE.md
  LICENSE  THIRD_PARTY_NOTICES.md  docs/adr/
  apps/studio-ui/              # React; no production import
  apps/studio-tauri/           # permissions, IPC, local I/O
  crates/project/              # serde, project validation
  crates/compiler/             # AOT, registry, manifest, report
  crates/media/                # decode, encode, QC, cache
  crates/license/              # M3 only, local verification
  packages/contracts/          # versioned schema + TS types
  packages/runtime-core/       # no host globals, no UI
  packages/backend-web/        # WebAudio; optional Media module
  packages/host-web/           # FetchProvider, lifecycle, timers
  packages/runtime-web/        # public facade/entrypoints
  packages/adapter-three/      # host-provided three.js
  packages/devtools/           # profiler, debug strings
  examples/html5/  examples/three/
  examples/desktop-tauri/      # game wrapper, separate from Studio
  examples/desktop-electron/   # P1 only
  tests/fixtures/  tests/conformance/  tests/browser/
  tests/audio-golden/  tests/desktop/  scripts/
  experiments/native-host/     # create only if M4 approved
```

Rust Cargo workspace + pnpm workspace；Node/Rust/toolchain 版本 M0 锁定，提交 lockfiles。`contracts` 无运行时依赖；core 仅依赖 contracts；web backend/host 依赖 contracts，facade 组装 core/backend/host；adapter 依赖 facade 的公开类型而非内部实现。Studio 可依赖 facade，反向禁止。用 ESLint no-restricted-imports、TS 类型检查、bundle metafile、core 在无 DOM 的 Node 环境测试共同验证边界。Core tsconfig 不含 DOM lib；不依赖 Buffer、fs、process、navigator、window、document、fetch、AudioContext、setTimeout。ArrayBuffer/Uint8Array/Promise 等 ECMAScript 能力允许。原生宿主未实现前不安装 QuickJS 或原生音频库。

## 04. 开源复用和依赖准入

| 模块 | 候选项目 | 使用决策 |
|---|---|---|
| 桌面壳 | Tauri 2；Electron | 分别用于 Studio/样例；不进入网页 |
| UI / 波形 | React、WaveSurfer.js | 编辑端使用；波形渲染不承担事件语义 |
| 模型/校验 | serde、serde_json、JSON Schema | 编译端完整校验、运行端轻量边界校验 |
| 音频处理 | Symphonia、Hound、Rubato | 按所需格式/feature 启用；不自研 |
| 编码/响度 | libopus、libopusenc、ebur128 候选 | 必须验证封装与底层原生许可、容器和链接方式 |
| Web backend | Web Audio API；Howler.js 对照 | 优先直接使用平台节点；若复用库实测更简洁且满足控制则采用 |
| 打包/测试 | esbuild/Vite、Vitest、Playwright | 仅构建测试期；真实 Safari 与移动设备另验 |
| 本地授权 | 成熟 Ed25519 实现 | M3 使用；不发明加密算法 |
| 原生储备 | web-audio-api-rs、node-web-audio-api、rquickjs | M4 前不进依赖；版本和支持节点待验证 |

流程：查上游 → 记录替代方案 → 锁版本/commit → 检查直接、传递、原生库和素材许可 → 最小 PoC → 测功能与大小 → ADR 批准 → 引入。MIT/BSD/ISC/Apache-2.0 优先；MPL/LGPL 需专门审查；GPL/AGPL 默认不用于闭源组合发行；无明确许可不得复制。不要把 GitHub 可读等同开源可用。每条依赖记录 SPDX、上游 URL、版本、用途、链接方式、分发产物、修改、NOTICE、审核状态、漏洞检查和替代方案。产生 SBOM/第三方声明。保留开源组件本身的原许可权利，专有产品 EULA 不能覆盖它们。

## 05. 工程模型与公开协议

区分 Authoring Project（专有编辑工程）与 Runtime IR/Manifest（公开、版本化的执行协议）。WorkUnit 管组织，不等于 Bank；Asset 管音频母版和授权；LogicalSound 管容器；Event 管动作；Bank 管加载生命周期；Bus 管真实信号路由。

| 实体 | 必须字段及规则 |
|---|---|
| Project | schemaVersion、projectId(UUID)、settings、registry、workUnits、assets、sounds、events、params、buses、banks |
| Asset | UUID、项目相对 path、sourceHash、channels、sampleRateHz、frames、loop、qualityClass、licenseRef、trimDb、loadPolicy、playbackMode |
| Sound | UUID、type=single/random/sequence/layer、children、weights、randomGainDb、randomPitchSemitones、noRepeat |
| Event | UUID、uniqueName、actions、busId、priority、maxInstances、cooldownMs；动作 play/delay/stopSelf |
| Parameter | UUID、type=state/switch/rtpc、default、scope、range、unit、curve、smoothingMs |
| Bus | UUID、parentId 或 null（唯一 master）、gainDb、mute |
| Bank | UUID、entryEvents、dynamicKeep、dependencies、budgetBytes、unloadPolicy |
| Build manifest | schemaVersion、runtimeRange、buildId、requiredFeatures、mediaVariants、banks、events index、ID map 版本 |

稳定 UUID 不随重命名改变。编译器保存单项目 uint32 ID registry，不回收删除 ID；0 保留；按类别命名空间或统一命名空间必须在 WP00 固化（默认统一）。所有引用用 ID，不依赖数组索引。跨版本 Bank 禁止混装，即便某 ID 没变。只支持 UTF-8；JSON 数字必须有限；拒绝未知必要 feature、环、重复名称、悬空引用、越界、超深容器；兼容扩展字段允许忽略。先 JSON，不提前二进制。协议变更需 fixture 与版本迁移。运行时不读取母版路径。

示例（省略非核心字段；WP00 必须生成可验证的完整 fixture，不直接把此段当正式 Schema）：

```json
{
  "schemaVersion": 1,
  "buildId": "demo-001",
  "runtimeRange": ">=0.1.0 <0.2.0",
  "requiredFeatures": ["buffer", "events", "bus", "spatial"],
  "assets": [{"id": 101, "variants": [{"url": "media/a.ogg", "mime": "audio/ogg; codecs=opus", "bytes": 8040}], "channels": 1, "sampleRateHz": 48000, "loop": null}],
  "sounds": [{"id": 201, "type": "single", "assetId": 101}],
  "events": [{"id": 301, "busId": 1, "priority": 50, "actions": [{"op": "play", "soundId": 201}]}],
  "banks": [{"id": 401, "events": [301], "assets": [101], "dependencies": []}]
}
```

公开规范包括：数据 Schema、参数单位、状态机、错误码、能力矩阵、黄金用例、示例媒体许可。独立实现可遵循协议但不代表官方认证。协议/类型/测试/官方 adapter 建议采用 MIT（正式发布前批准）；规范文本许可另行确定。不得在协议层绑定付费授权签名，否则社区无法独立实现；专有产品授权留在 Studio/Compiler 与 Runtime 分发条款。

## 06. 可移植 Core 与宿主契约（重要）

目标是隔离宿主差异，不做万能音频引擎。以下 TS 是接口提案；WP00 冻结字段和完整类型、测试后才实现。Core 只接触数值句柄，不能暴露 AudioNode/AudioBuffer/HTMLMediaElement。所有音频绝对时间使用 audio clock 秒，公共 fade/delay/smoothing 使用毫秒，源帧用整数；Position 单位米。对象 ID 非指针，生命周期内唯一，不复用失效句柄。

```ts
export type Id = number;
export type Vec3 = readonly [number, number, number];
export type Pose = { position: Vec3; forward: Vec3; up: Vec3 };
export type CancelToken = { cancelled: boolean; subscribe(cb: () => void): () => void };
export type Result<T> = { ok: true; value: T } | { ok: false; error: AudioError };
export type AudioError = { code: ErrorCode; detail?: string };
export type ErrorCode = 'AUDIO_LOCKED' | 'BANK_NOT_LOADED' | 'UNKNOWN_ID'
  | 'INCOMPATIBLE_BUILD' | 'UNSUPPORTED_FEATURE' | 'DECODE_FAILED'
  | 'LOAD_FAILED' | 'CANCELLED' | 'VOICE_LIMIT' | 'INVALID_ARGUMENT'
  | 'INSTANCE_ENDED' | 'DISPOSED' | 'BUDGET_EXCEEDED' | 'BACKEND_FAILED'
  | 'ASSET_NOT_READY' | 'MEDIA_NOT_READY' | 'MEDIA_UNSUPPORTED' | 'MEDIA_TIMEOUT';
export interface Clock {
  nowSec(): number; // same monotonic audio timeline used by backend
  state(): 'running' | 'suspended' | 'closed';
}
export interface Scheduler {
  wakeAfter(ms: number, cb: () => void): () => void; // cancellation
}
export interface AssetProvider {
  read(relativeUrl: string, maxBytes: number, token: CancelToken): Promise<Uint8Array>;
}
export interface CapabilityProfile {
  features: readonly string[];
  spatial: readonly ('equalpower' | 'hrtf')[];
  codecs: readonly string[]; // verified support, not only extension
  maxVoices: number;
  maxHrtfVoices: number;
}
export interface PlaySpec {
  assetId: Id; busId: Id; atSec: number; offsetSec: number;
  loop?: { startSec: number; endSec: number };
  gainDb: number; rate: number; emitterId?: Id;
}
export interface DecodedMeta {
  sampleRateHz: number; frames: number; channels: number; pcmBytes: number;
}
export interface AudioBackend {
  readonly clock: Clock;
  readonly capabilities: CapabilityProfile;
  unlock(): Promise<Result<void>>;
  decode(id: Id, bytes: Uint8Array, mime: string): Promise<Result<DecodedMeta>>;
  releaseAsset(id: Id): void;
  createBus(id: Id, parentId: Id | null): Result<void>;
  setBusGain(id: Id, db: number, atSec: number, rampMs: number): void;
  start(voice: Id, spec: PlaySpec): Result<void>;
  stop(voice: Id, atSec: number, fadeMs: number): void;
  setVoiceGain(voice: Id, db: number, atSec: number, rampMs: number): void;
  setRate(voice: Id, rate: number, atSec: number): void;
  setFilter(voice: Id, hz: number, atSec: number, rampMs: number): void;
  setListener(pose: Pose, atSec: number): void;
  setEmitter(id: Id, pose: Pose, atSec: number): void;
  removeEmitter(id: Id): void;
  onEnded(cb: (voice: Id) => void): () => void;
  dispose(): Promise<void>;
}
```

约束：`start` 对每个新物理 voice 唯一；暂停后 resume 创建新物理 voice ID，逻辑 EventHandle 不变；迟到的 ended 通知按 generation 丢弃；`stop` 在 fade 后结束、必须保证仅一次完成通知。Backend 不直接修改 Core 的 State/Bank。解码不可真正取消时，Core 先取消逻辑请求，完成后丢弃并释放该代际，避免覆盖同 ID 新任务；实现以每资产 in-flight 合并或独立临时解码句柄保证无竞态。WP00 需确定真实异步失败路径与 callback reentrancy；不得在 JS/FFI 回调内同步重入 Runtime。

首版 pause/resume 由 Core 保存 offset 和活动动作，backend 停止再启动 Buffer；不依赖 AudioBufferSourceNode 可复用（其为一次性 source）。Media Mode 通过可选子契约接入，P0 只提供普通 BGM 能力；未实现的精密 seek/loop 等 feature 直接拒绝。媒体接口不向 Core 暴露 DOM 对象；具体能力与接口见 §10.2。MockBackend、VirtualClock、ManualScheduler 可在 Node 运行，不依赖音频设备；用于语义测试而非假装音质测试通过。

## 07. Event、容器、参数及混音语义

- EventHandle 对应一个逻辑实例，可包含多个 Voice。状态 Created → Preparing → Playing ↔ Paused → Stopping → Ended；失败 Failed、开始前取消 Cancelled；所有终态不可复活。Stop 幂等，取消延迟动作，淡出后释放；自然结束仅一次。实例数、冷却和 voice 上限在分配前检查。事件只使用已 ready Bank，不在 postEvent 内隐式 fetch/decode。
- P0 动作 Play、Delay（相对实例音频时钟）、StopSelf；API stop/pause/resume。Delay 串行推进动作指针；Play 默认启动后继续下一动作，不等待声音结束，Layer 同一个 atSec。复杂 Branch/外部 Event 链、Seek、任意脚本延期。Pause 时剩余 Delay 保留；暂停/恢复只保证 P0 支持组合。
- Single 直接选素材；Random 权重非负、总和大于 0、防重复（仅一项时允许）；固定 PRNG xorshift32，种子 uint32 非零，按 unsigned 位操作输出 u/2^32，零种子映射固定非零值；Golden fixture 固化选择序列。Sequence 游标按 sound+emitter（无 emitter 则全局）隔离，顺序循环，显式 reset；Layer 全部子项同一逻辑时间启动，先做声部容量检查。默认禁止容器递归超过 16 层；P0 不做虚拟声部续播。
- State 全局离散；Switch 实例 > emitter > 默认；触发时选定容器分支，播放中仅更新动态绑定的 Gain/Filter/Pitch，不重抽素材。RTPC Instance > Emitter > Global > Default；线性分段、超范围 clamp，拒绝 NaN。控制求值约 30Hz，参数平滑交给 backend，禁止每帧重建节点。
- Gain 分层：asset trim + sound gain + event gain + RTPC offsets（dB 相加）→ voice Gain；Bus 层级与用户音量由真实 Bus 节点独立应用一次。Pitch 半音加总，rate=2^(semitones/12)；P0 动态 rate 使用分段常数并记录变化时间，暂停位置按积分；若无法可靠支持动态 rate + 非常规 Loop，则明确拒绝组合，不返回伪成功。Filter 每属性最多一个动态来源；冲突构建报错。
- P0 Mixer：Master/SFX/Music/UI 树、dB、Mute、独立用户音量。Solo 仅 Studio 试听。VCA 逻辑增益与 Snapshot 延期；Ducking P1 事件触发（Attack/Hold/Release、Depth、重触发策略），不自研侧链 DSP。Limiter 非必需，保留混音余量。
- Voice 上限默认参考 32、HRTF 8；优先级 0–100（100 最高）；新 voice 严格高于候选才偷声，同优先级拒绝；候选优先最低 priority、最早创建。淡出中的物理节点单独计数并限额，防止短时间超配；Layer 默认整组接受/拒绝，避免部分层启动。移动设备按实测下调。

## 08. Web Backend、API、three.js 与页面生命周期

Web Backend 用 AudioContext、AudioBufferSourceNode、GainNode、可选 BiquadFilterNode/PannerNode；节点链 Source → VoiceGain → Filter → Panner → CategoryBus → Master → destination。2D 不创建 Panner；未启用功能不加载模块。Context 可由宿主注入；只关闭自建 Context。解锁必须在真实用户手势中尽早调用 resume；不要先 await 网络再解锁。前台恢复时重新确认 Context state；后台默认暂停音乐、停止过期 UI 事件，游戏可配置；不得补播历史交互。

```ts
import { createAudioRuntime } from './audio/runtime-web.js';
import { createThreeAdapter } from './audio/adapter-three.js';
const audio = createAudioRuntime({ baseUrl: './audio/', maxVoices: 32 });
const spatial = createThreeAdapter(audio, { unitsPerMeter: 1 });
spatial.bindListener(camera);
const door = spatial.bindEmitter(doorObject);
button.addEventListener('click', async () => {
  const ready = await audio.unlock();
  if (!ready.ok) return showAudioError(ready.error);
  const bank = await audio.loadBank('lobby');
  if (!bank.ok) return showAudioError(bank.error);
  const play = audio.postEvent('door.open', { emitter: door.id });
  if (!play.ok) showAudioError(play.error);
});
// render loop: spatial.update();
// on scene exit: door.dispose(); await audio.unloadBank('lobby');
// on game shutdown: spatial.dispose(); await audio.dispose();
```

上述调用为 API 目标示例，需定义所有 public 类型：loadBank/unloadBank 返回 Promise<Result<void>>；postEvent 同步 Result<EventHandle>；handle.stop(fadeMs)、pause/resume 返回 Result；setState、setSwitch、setRTPC、setBusVolume、resetSequence；dispose 幂等。事件名仅由 facade 的生成映射解析，核心用数字 ID；可仅导出数字常量减少生产字符串。所有异步 API 在 dispose 后拒绝，UI 可显示错误，不传播未经处理的 Promise rejection。

three adapter 不接管 render loop，不捆绑 three.js；依赖 host 现有 Camera/Object3D。统一右手系、单位米，three 相机前向世界 -Z、上方向 +Y，使用 world transform，不读局部坐标。每 tick 更新活跃对象，批处理变化，消除每帧对象垃圾；绑定/解绑明确，不保留销毁对象引用。距离默认 Core 曲线衰减，Web Panner rolloffFactor=0，锥形衰减单一所有者；不同时用 three.PositionalAudio 和 Audivren 对同一声源重复空间化。HRTF 与 equalpower 真实浏览器测试；移动按能力限制。初版不做 Doppler/遮挡/Portal。

## 09. Bank、AOT、资源加载和部署

Compiler Rust：读工程 → Schema/引用/素材权限验证 → 从 Bank events/dynamicKeep 遍历所有可能分支 → 分配稳定 ID → 编码和 QC → 去重 → Feature Mask/生成事件映射 → 预算报告 → staging → 验证 → 原子切换发布指针。JSON Manifest + 独立哈希媒体是默认；单 Pack/单 HTML 延后，禁止随手设计私有复杂二进制。所有媒体引用相对产物根目录，无绝对文件路径。M0 可用临时打包脚本对比 Loose Files 与小型 Pack；通过实测及 ADR 批准后才进入生产，默认仍是独立文件。Pack 必须支持整包 GET，不依赖 Range。

Bank 状态 Unloaded/Loading/Ready/Unloading/Failed；并发同 Bank load 返回同一事务（不自动增加多次持有引用）；跨 Bank 按 targetHash+codec/profile 合并 Asset；每 Bank 持有一份逻辑资源引用；只有 resident 或显式 pin 持有 PCM 驻留权，活动 Voice 独立持有，正在加载有临时持有。逻辑索引引用不阻止 on-demand 空闲 PCM 回收。失败必须按本事务获取列表逆向回滚，不能清除其他 Bank 的资源。卸载取消本 Bank 任务，停止其 Event 实例，待物理 Voice 结束后减持；共享 PCM 只在驻留 pin、活动 Voice、准备租约及 pending 均为 0 时才允许释放或进入受限空闲缓存；逻辑索引可继续存在。共享压缩媒体的引用和缓存独立管理。每个 load 有 generation/取消标记，迟到结果不得使已卸载 Bank Ready。P0 固定策略，复杂保留/虚拟化延期。

FetchProvider 使用显式 base URL，拒绝非法路径、跨域跳转（仅配置允许的 CDN）、超大响应；下载并发建议 4、解码 2，支持 timeout/取消；先检查 manifest 声明的压缩/解码预算，再实际核对文件与 decoded meta；解码后才可知的内存为估算，不能承诺阻止浏览器内部分配。生产最小校验保留；目标 hash 验证可按部署策略启用，hash 不是签名。弱网错误可重试，重试不复用过期 generation。

```text
dist/<buildId>/
  runtime-web.js  spatial.js  adapter-three.js
  manifest.json   banks/lobby.json   banks/common.json
  media/<hash>.ogg   media/<hash>.wav
  sdk/events.ts   sdk/events.d.ts   # 按项目需要发布
  build-report.json   THIRD_PARTY_NOTICES.txt
  credit.txt
```

构建缓存键 = sourceHash + encoder version + codec options + target profile + loop/trim/channel settings；仅改 Event 不重编码。输出可复现测试排除时间戳与绝对路径；跨 OS 编码器差异须记录，不承诺任意平台 bit-identical。发布使用 buildId 目录与 manifest 最后切换；客户端固定版本，旧媒体保留至迁移完成。桌面离线全部必要媒体打包，Web 首屏按 Bank 加载。生产不包含母版、私有工程、源码映射或授权私钥；debug 信息独立供开发者下载。热重载 P1 采用完整 Bank/构建事务替换，失败保留旧版本，不保证播放中每种编辑无缝切换。


### 9.1 Audio Resource Manager（P0；WP03A 原型，WP04 正式化）

在 Core 管理逻辑引用与预算，Host/Backend 管实际字节、网络和节点；不引入另一个音频引擎。每资产维护独立 residency（unloaded / encoded / decoding / decoded / failed）与 activeVoiceCount、bankPins、preparePins、pendingCount、generation、lastUsed。播放是引用状态，不是互斥驻留状态。缓存键包含 targetHash、codec/profile 与实际解码采样率；Media 另设压缩缓冲账本。

| loadPolicy | 行为 | 典型素材 |
|---|---|---|
| resident | Bank Ready 前完成解码，Bank 持有 pin，退出后释放或进入限额缓存 | UI、脚步、常用交互 |
| on-demand | Bank Ready 只表示索引/必需资源可用；游戏显式 prepareAssets / prepareEvent 后才能触发 | 剧情、低频交互 |
| media | 独立 Media 模块显式 prepare，等待可播放；不将整首曲目解码进 AudioBuffer | 长 BGM、长环境 |

`prepareEvent(id, token): Promise<Result<PreparationHandle>>` 仅准备当前可达分支（无法预知的 Random/Switch 分支需全部准备或显式拒绝）；成功返回有界准备租约，调用方在触发事件取得 Voice 引用后显式 release，或在取消/场景退出时统一释放；设置租约超时策略并避免准备成功后尚未播放就遭 LRU 淘汰。`postEvent` 未准备返回 ASSET_NOT_READY，不启动 fetch/decode。新增错误码 ASSET_NOT_READY、MEDIA_NOT_READY、MEDIA_UNSUPPORTED、MEDIA_TIMEOUT。WP00 更新契约/fixture；API 仍属草案，按工作包实现。默认下载 4、解码 2；移动配置可降为 2/1。超时/取消、失败回滚、同键合并任务；不能取消的原生解码保留预算直至完成并释放对应代际。

PCM 预估 = ceil(有效时长 × 实际 AudioContext.sampleRate) × 声道数 × 4；解码完成以真实 frames × channels × 4 修正。解码前原子预留 estimatedPcmBytes，并独立预留压缩输入及可能的 ArrayBuffer 副本；并发队列须计算 resident + reserved + 新任务估计，超限先淘汰零 bank/prepare pin、零 voice、零 pending 的 LRU 条目；不足则等待释放或显式 BUDGET_EXCEEDED，不静默降码率。LRU 只用于允许缓存的非活跃资产；卸载与 dispose 后仍引用的资源不得释放，dispose 应最终清除自身所有引用。浏览器 GC、内部解码工作区和媒体内部缓冲不可精确控制，预算不是物理内存保证。

场景切换：冻结旧场景新事件 → 取消旧预读 → 根据预算选择可重叠预载或先淡出/卸载再加载 → 新 Bank Ready → 激活新场景。不能假设两个 32 MiB Bank 重叠仍是 32 MiB。记录 steadyPcm、reservedPcm、peakManagedPcm、encodedCache、inflightEncoded、copyBytes、activeNodes、pendingTasks、mediaBlobBytes 和可观测进程内存趋势；不要把估算与测量混在同一字段。默认不持久化 PCM，不依赖 Service Worker。实际浏览器内存测试见 §17。

### 9.2 通用静态托管和 Cloudflare Free 构建配置（P0）

Compiler 输出可直接部署的完整静态目录：HTML/JS/JSON/哈希媒体/必要示例资源。默认同源、相对 URL、正确 MIME；不依赖 R2、KV、D1、SSR、动态鉴权、专用服务器、Range、Service Worker、COOP/COEP 或 SAB。网站即使有自己的 Worker，也必须让音频资源优先走静态资产路径，不配置全局 run_worker_first。不得为兼容而偷偷创建云资源或把客户母版部署到公网。

Cloudflare 官方文档核对（2026-11-30）：Free 每 Worker 版本 20,000 个静态文件，单文件 25 MiB（26,214,400 bytes）；直接命中静态资源的请求免费且不限次数，动态 Worker 请求另计。Static Assets 的 Range 请求默认返回完整 200，不提供 206/Content-Range；所以所有 P0 验收必须在返回完整 200 的服务器及实际 Cloudflare 静态部署完成。Limits 可变，发布前重新核实；不把 CDN 的普通 Range 能力混同 Static Assets。来源见 §19。用户明确批准前不得启用动态 Range Worker 或 R2。

配置示例（Compiler 读取，非 Wrangler 官方字段；以 WP04 Schema 为准）：

```yaml
profile: cloudflare-static
qualityProfile: high-quality
maxAssetBytes: 26214400
maxAssetCount: 20000
initialAudioBudgetBytes: 1048576
steadyPcmBudgetBytes: 67108864
peakManagedPcmBudgetBytes: 83886080
maxEncodedMusicBlobBytes: 16777216
requiresRange: false
requiresDynamicServer: false
requiresObjectStorage: false
```

部署检查遍历最终完整网站 dist（包括非音频文件、实际部署的旧版本、回退媒体、所有 JS chunk）；仅音频构建时标记 `scope=audio-only`，不能宣称整站合格。大于单文件限制或文件数超限为阻断；首包/内存建议预算可由负责人调整，但必须保留报告、实际音质和设备验收。输出 `deployment-report.json`：profile、scope、fileCount、largestFiles、oversizeFiles、totalBytes、initialAudioBytes、fallbackVariantBytes、requiresRange、requiresDynamicServer、limitsVerifiedAt。超过单文件限制先检查资源可达性、按音乐章节/媒体拆分或使用经验证独立可解码片段；不自动降质。尚未实现精密分块时应明确阻断相关能力，不用字节切片冒充可播放媒体。

缓存：哈希媒体 immutable；manifest/HTML 按部署能力及时更新；同 buildId 下不得混用资源。Cloudflare 版本切换可能造成旧页面引用旧文件失效；WP08 验证部署版本一致性、缺失文件明确报错并提示重新加载；是否保留旧资产取决于实际部署策略及文件配额。GitHub 仓库容量与上传约束独立于 Cloudflare；母版保留本地或授权的私有存储，不把大型二进制及全部历史构建塞进 Git。

## 10. 高品质、小包体与长音乐

保留无损 WAV/FLAC 母版；不将旧有损文件重新编码作为正常工作流。逐素材决定声道、质量档、码率和 PCM 例外。3D 单声道属于作者选择，禁止盲目折叠立体声或统一降采样。优先复用成熟工具对 Opus 容器进行编码与参考解码；实际目标测试后再选择 Ogg Opus/其他容器，不能仅依靠扩展名或 canPlayType。回退格式按能力选一个下载，不能默认同时下载所有变体。对不能精确对齐的短 Loop 使用 PCM。

| 素材 | Opus VBR 起点 | 复核重点 |
|---|---|---|
| 普通语音 | 32–48 kbps mono | 清晰度、齿音 |
| 普通 3D SFX | 48–64 kbps mono | 起音与高频、空间化后听感 |
| UI/金属/攻击瞬态 | 64–96 kbps mono | 预回声、瞬态、噪声 |
| 关键立体声 | 96–128 kbps stereo | 宽度、尾音 |
| 普通环境 | 96–128 kbps stereo | 复杂段升 160–192 |
| 高品质 BGM | 192–256 kbps stereo | 动态、声像、尾音；逐素材听测 |
| 官网重点音乐 | 256–320 kbps stereo | 对比母版，必要时 PCM/FLAC（目标解码支持且预算允许） |
| 极短或敏感 Loop | PCM 优先例外 | 采样边界、无多余静音 |

QC：全量参考解码检查有效长度、声道、峰值、true peak（工具能力允许时）、带宽异常、Loop 边界、编码前后电平差；短 SFX 不以 LUFS 统一判定。关键素材电平匹配 A/B，必要时 16 轮 ABX（12 次正确只是触发复核参考，不代表未达到即可证明透明）；目标实际浏览器/桌面壳再听测；验收含素材 Solo、Event 多层叠加、真实 three.js 混音三个层次。压缩导致可感知损失时提高码率、调整素材或 PCM，绝不静默降质。报告含 sourceHash、targetHash、编码器版本、参数、有效 PCM 帧/采样率、Loop、字节、QC/听测状态、复核人、例外原因。

### 10.1 Buffer Loop（P0）

**Buffer Loop (P0)**：工程保存源采样率和整数区间 [startFrame,endFrame)，参考时间 = frame / sourceRate。输出保存有效解码时间及编码延迟/裁剪信息；解码可能自动重采样，需按目标解码采样率映射边界并用真实数据验证，不能重复补偿已由解码器处理的 Opus pre-skip。AudioBufferSourceNode.loopStart/End 用秒，P0 固定速率无限循环；自然结束、停止和暂停测试。Intro→Loop→Outro 和有限动态变速循环仅在测试通过后开放（P1/P2）。

### 10.2 普通高品质音乐 Media（P0 可选入口，无 R2/Range）

HTMLMediaElement + MediaElementAudioSourceNode（同一 element 不重复创建 node），接入 Music Bus、Master、用户音量与淡入淡出；支持 play/pause/stop、普通循环。Media 模块未使用时不进入 Micro/Standard 入口；单独报告字节。不是精密 Streaming，不保证 gapless、采样级 Seek 或精确浏览器内部缓冲。M0 WP03B 对比以下路径，优先选择实测有效的最简单实现：

1. `direct-media`：普通静态 URL，浏览器自行加载，按实际 `playing/canplay/error` 和播放 Promise 判断。无 Range 环境可能完整下载、Seek 失败或不出声，必须实测，不能把 `preload` 当内存/网络上限。
2. `blob-media`：若 direct 不兼容，显式整文件 GET，经有界读取校验大小，构造 Blob + object URL 后交给 MediaElement；这不是网络流式播放，会先下载完整压缩媒体，不把整首解码成 AudioBuffer。默认单曲压缩预算 16 MiB（独立于 25 MiB 部署硬上限），临时下载/Blob 副本与旧曲重叠另计；内存不足则拒绝或先释放旧曲。使用 `src` 清空、pause、load、节点断开、撤销 object URL、移除监听器等生命周期清理；旧代际回调不得恢复过期曲目。Media Blob 兼容性仍需 Safari/Chrome/桌面壳验证。
3. `buffer`：仅对短音乐/短循环且 PCM 预算允许时降级；不允许把任意长曲静默变成完整 AudioBuffer。以 5 分钟 48kHz Float32 stereo 为例，完整 PCM 约 115.2 MB（109.9 MiB），而 256 kbps 压缩媒体约 9.6 MB（9.16 MiB），两者必须分账。

媒体能力由真实格式样本和目标宿主探测；Ogg Opus 优先候选，必要时 AAC/M4A 等回退需先验证实际编码工具、容器、许可证及目标能力。仅下载选定变体，失败时释放旧变体再试下一个；不承诺所有 Safari 版本支持所有 Opus 容器。用户手势内尽早 unlock，已准备音乐才 play；若被拦截，返回可重试错误，不自动无限重试。未通过路径时，视觉交互继续，明确提示重新播放或该目标不支持；禁止静默无声宣称成功。

可选接口草案（仅控制与能力；由 Web Backend 实现，不引入 DOM 到 Core）：`prepareMusic(assetId, token) → Promise<Result<MusicHandle>>`；`playMusic(handle, options) → Promise<Result<void>>`；`pauseMusic(handle) / stopMusic(handle, fadeMs) / releaseMusic(handle)`；可选 `seekMusic(handle, seconds)` 仅在 capability 明确支持时暴露。逻辑 handle 带 generation，`stop` 淡出后停止并释放活动引用，`release` 幂等且拒绝迟到任务。Media 的真实开始时间来自媒体事件/后端，不能假设与音频时钟样本严格同步。循环不无缝时按普通 BGM 标记，不得以音质验收替代 gapless 验收。

单文件估算（5 分钟 stereo，整条平均码率，未计容器开销）：192 kbps ≈ 7.2 MB；256 ≈ 9.6 MB；320 ≈ 12 MB。均低于当前 25 MiB 静态单文件上限；最终以真实编码文件字节为准。首屏不包含完整长音乐，点击进入案例或进入预备阶段后再加载，提供 loading/ready 状态，避免拖慢官网首页。

### 10.3 精密流式与静态分块（P2，独立审批）

**Precision Streaming (P2)**：单独入口；在有明确长音乐无缝需求时，验证容器 demux、分块解码、预卷/裁剪、预读、AudioWorklet 或 AudioBuffer 前瞻调度、Seek generation、欠载及恢复。WebCodecs 需要单独能力判断、WASM 解码按需，基础运行包不强制 COOP/COEP 或 SAB。需 100 次回绕、一小时播放内存趋势、Seek 压力和主线程阻塞证据；未通过不发布该功能。纯静态分块候选：从无损源生成独立可解码的 5–15 秒片段（长度为实验起点），每段 URL 独立 GET 200，manifest 记录起始帧、有效帧、采样率、裁剪/预卷、字节与 Hash；不能直接切 Ogg/MP4 压缩字节。先验证编码接缝、重采样、pre-skip、尾部填充、预调度和弱网欠载，再决定是否使用 AudioWorklet。只保留当前/下一段等有界窗口，释放已播片段；Seek 取消旧代际；不得靠跨淡化掩盖需精确对齐的接缝。无 Range 是必要条件；此能力未通过不阻塞已验证的普通 BGM，但需要长曲精密循环的项目不能冒充支持。

预算：压缩媒体 MB ≈ 时长秒 × kbps / 8000；200 条×2秒×64kbps≈3.2MB，Float32 48kHz mono 全解码≈76.8MB。按场景 Bank 限驻留。先去重、裁剪不可达、拆 Bank、复核无效尾音，再考虑非关键码率；下载体积与 PCM 内存分开。目标不是通过降质赢得包体数字。

### 10.4 可调质量与资源配置

| 配置 | 初始音频建议 | 初始/场景稳态 PCM 建议 | 场景 managed PCM 峰值起点 |
|---|---:|---:|---:|
| Micro 广告 | 128 KiB | 4/8 MiB | 12 MiB |
| Lite 互动网页 | 256 KiB | 8/16 MiB | 24 MiB |
| Standard Web 游戏 | 512 KiB | 16/32 MiB | 48 MiB |
| High Quality 官网展示 | 1 MiB | 16/64 MiB | 80 MiB |
| Desktop Web | 自定义 | 自定义 | 自定义 |

配置数字均为 M0 实验起点（不是设备安全上限）；峰值包括在途 PCM 预留，不包含所有浏览器内部内存；压缩缓存/Blob/临时副本独立设上限。High Quality 不强制移动端驻留 64 MiB；目标设备未通过则拆 Bank、限制同时驻留、提前释放或提供小场景，不静默降质。质量档与预算独立，不因授权等级、网络慢或移动端自动降低关键素材品质。

## 11. 桌面打包方案（官方可验证样例）

### 11.1 Tauri 游戏壳（P0）

从已有 examples/three 构建静态 dist，将该 dist（含音频构建目录）作为 Tauri frontendDist。Studio 与游戏壳是两个独立应用 ID、权限配置和包；游戏不需要 Rust Compiler、Studio 或授权验证私钥。Windows 先验收 x64；macOS Apple Silicon 优先，Intel/Linux 按实际测试发布支持。不要为了平台列表承诺未测试架构。

实施步骤：
1. 固定 Vite 构建为可相对基址部署；禁止写死 localhost、网站 CDN 或绝对 /media/ 路径。通过 URL 解析/资源根抽象加载 Bank。构建时将所有离线所需媒体加入资源清单并验证存在。
2. 使用官方 Tauri 2 初始化独立样例壳；生产使用内置资源协议（不是开发服务器），默认无任意文件读写权限；优先从 webview origin 读取静态媒体。若特定系统协议不支持某媒体方式，用受限本地 AssetProvider 或经安全配置的自定义协议；不得通过开放全文件系统解决。
3. 测试点击解锁、Buffer decode、HRTF、切换场景/焦点、最小化恢复、音频设备变化、关闭窗口和重新启动。Media 模式使用 §10.2 已验证的无 Range 路径；测试本地协议的 MIME、完整 GET、Blob fallback 和普通循环；精密 Seek 不在 P0 保证范围。所有发行所需音乐必须随包存在，不回连 CDN。
4. 安装/发布按目标 OS 打包（Windows installer 或可执行产物、macOS APP/DMG）；签名/公证属于发行方责任。Windows WebView2 安装方式按需选择，离线安装必须有可用运行环境；断网运行通过不等于裸机断网安装通过。
5. 记录测试环境：OS/CPU、WebView 版本、运行包 hash、游戏资源 hash、完整安装包大小、Web 音频 JS gzip 和原始字节、启动/首次解锁时间、声音/退出测试。对照浏览器同一 Bank 的行为。不把系统 WebView 下载大小混入音频 Runtime 预算，也不隐去完整安装依赖。

### 11.2 Electron 游戏壳（P1）

直接复用同一静态游戏/Bank，不引入 node-web-audio-api（renderer 已有 Web Audio）。BrowserWindow renderer 禁止 nodeIntegration，启用 contextIsolation 和 sandbox，限制导航与新窗口；本地自定义受限协议优先于 file://，preload 仅暴露必要能力。CSP 限制脚本/资源来源；不允许远端网页获得任意 IPC。关闭窗口时 dispose 自有音频对象。若用本地 HTTP server 替代协议，需绑定 loopback、限制访问、随机端口和停止清理；默认不采用额外服务器。独立记录 Electron 壳尺寸和内存，不能宣称等同 Tauri。

### 11.3 交付方式

官方 SDK 交付一个可移植 Web 音频 dist 和打包指南，不替用户生成所有游戏 EXE。提供两个可复现示例仓库目录与构建命令；用户可以把自己的 Web 游戏整体封装发行 Steam/itch.io 等（上架仍遵守平台自身要求）。生产包内授权署名与 NOTICE 必须保留；已发行游戏无联网授权检查。

## 12. 社区桥接与原生宿主技术储备

### 12.1 社区 Web Bridge

Godot Web 通过 JavaScriptBridge；Unity Web 通过 .jslib/.jspre。桥接职责只包括初始化 Runtime、loadBank/postEvent/setRTPC 等命令、Emitter 变换、销毁、回调/错误转换；不重复实现语义。Promise 异步加载用 requestId 和完成回调/轮询映射；EventHandle 不能跨语言直接传 JS 对象，使用整数 ID + 代际。传数值数组/字符串命令，不传逐帧 PCM；RTPC 与变换批量更新，限制每帧跨语言调用。用户点击解锁由实际网页手势处理；暂停/恢复策略统一；引擎自带音频与外部 Runtime 是独立图，不能宣称自动接入其 mixer。社区负责引擎版本适配及打包；官方只提供协议和 fixtures。未通过测试不加 Official 标签。

### 12.2 原生路线选择（全部实验，不在 P0/P1）

| 路线 | 优点 | 主要风险/验证 |
|---|---|---|
| 原生引擎内嵌 WebView | 完整复用 Web backend | 后台/隐藏 WebView 的声音、跨进程调度、额外内存、安全权限和部署；不默认可用 |
| Node + node-web-audio-api | 快速在浏览器外验证 JS 语义及 Rust 音频 | Node-API 二进制、平台依赖、体积、设备输出；不能直接当 C# 插件 |
| QuickJS + web-audio-api-rs | 有望省去完整浏览器/Node，复用 Core JS | JS 宿主绑定、线程、异步任务、设备/格式覆盖、FFI 与发行均需开发验证 |
| 引擎自身音频后端 | 最自然的引擎混音与生命周期 | 社区独立执行器需要实现容器/RTPC，语义测试成本 |

### 12.3 Native Host 原型顺序（M4 才建目录）

N0：在无 DOM 的 Node 环境跑所有 Core conformance + MockBackend。确认 bundle 不含浏览器专属 API；记录 VM 所需 JS 特性、Promise、typed array、模块格式。
N1：采用 node-web-audio-api 建真实 backend 原型，只实现 unlock/init、decode、play/stop、gain、pitch、bus、loop、3D 与结束回调的最小子集。比较 reference fixtures/实机录音、设备兼容、解码格式、延迟、RSS、包体；不要因为 API 形状相似便假定完整兼容。
N2：rquickjs/QuickJS 嵌入 Rust host，加载由同一 Core 编译的 JS bundle；不复刻整个浏览器 Web Audio API，只提供 §06 需要的 AudioBackend 宿主绑定。实现 Rust AssetProvider（限定游戏资产根）、Clock/Scheduler、Promise job pump 与 typed-array 数据传递；测试上下文销毁、异常边界、VM 内存限制和循环执行限额。不得让 JS 在实时音频回调执行。
N3：将 web-audio-api-rs 或经 M4 对比后选定的成熟音频后端置于独立宿主控制线程/音频线程。音频实时回调禁止分配、阻塞、锁竞争、日志、文件 I/O、JSON/JS/FFI 回调；使用有界命令队列和 completion 队列，溢出有明确策略。Rust 端预解码/准备资源；JS 负责控制逻辑而非逐采样处理。
N4：最小 Windows x64 DLL + 命令行 smoke test。再验证 macOS arm64/Linux（按需求），后续可考虑移动，但不承诺 iOS/Android/主机平台。先出可用宿主再由社区写 C# 或 GDExtension wrapper；避免立即开发 UE/Unity 完整编辑器插件。

### 12.4 C ABI 候选契约（只记录，不冻结、不实现）

```c
/* illustrative only; exact ABI after native proof */
uint32_t av_abi_version(void);
int32_t av_create(const uint8_t* config, size_t len, uint64_t* out_ctx);
int32_t av_submit(uint64_t ctx, const uint8_t* bytes, size_t len);
int32_t av_poll(uint64_t ctx, uint8_t* out, size_t cap, size_t* written);
int32_t av_destroy(uint64_t ctx);
```

早期命令可采用版本化 UTF-8 JSON（控制线程，非音频线程），字段为 requestId、op、args，返回按 requestId 关联；基准证明必要才改紧凑 POD。所有入参长度/指针/句柄校验；宿主复制输入或明确所有权；输出 caller-allocated buffer，禁止跨 allocator free；禁止 panic/unwind 跨 FFI；context 销毁必须停止线程与回调；明确线程亲和性、同步/异步调用、返回码和 ABI version。稳定 ABI 至少有两个实际宿主使用后再承诺。协议层与宿主私有实现分离。

### 12.5 Native 决策门

必须证明最小 Node/QuickJS 原型可运行同一项目的 Event、Bank、RTPC、3D、Loop；Core 语义不变；真实设备能播放且退出无挂起；与 Web 目标独立度量完整二进制依赖、启动、IPC/队列延迟、CPU、RSS、音频欠载、许可及设备支持。Native 不采用 Web 的 21 KiB 预算；若体积/维护成本超过业务收益，停止官方 Native Host，保留协议供社区采用独立引擎后端。不因原生实验失败阻塞 Web/桌面 Web 发布。

## 13. Studio 实施与 SoundBot 互通

界面三栏：左 WorkUnit/Assets/Events/Banks 与搜索；中 Waveform、Event 动作列表、RTPC 曲线、3D 预览、Mixer 标签；右 Inspector；底部 Transport、Voice 计数、错误列表与 Build Report。专业但简单，不开发通用节点图语言。UI 不直接操作业务数据副本，所有编辑经 Command Model，支持 Undo/Redo 与自动保存；工程写临时文件后原子替换，崩溃恢复不覆盖原始版本。媒体导入复制/引用策略明确，项目相对路径，缺失文件可重新定位。波形用峰值缓存和虚拟列表，大库不把完整 PCM 经 IPC 往返。试听与产物使用同一 Runtime，原始/编码 A/B 由实际目标路径播放；目标 WebView 与浏览器仍需实测差异。

Rust IPC 命令白名单：project_open/save/import/validate；media_probe/peaks/encode/qc；compiler_build/cancel；asset_read（限定根）；license_verify（M3）；每个命令 typed input/output、超时、进度和错误码。不暴露任意 shell 或任意路径；项目外素材需用户确认并导入，解压/路径穿越/符号链接检查。大文件通过受限资源协议/路径读取，不用 JSON/base64 批量传 PCM。可取消构建不得破坏上一可用输出。

SoundBot 初期通过 WAV/FLAC + sidecar JSON（sourceHash、tags、loopFrames、sampleRateHz、licenseRef、renderVersion）交换，不绑定进程和数据库；共享字段由 contracts 定义，导入失败有明确信息。WAAPI 属后续可选桥，不需要 Wwise 作为 Audivren 运行依赖。任何素材库许可证不允许裸素材分发时，不把原始音效暴露为可下载样例；实际项目音频可从浏览器提取的风险需评估并采用符合许可的自制或可分发素材。

## 14. 授权、开放策略、商标与 IP

Studio/Compiler/官方 Runtime：专有分发，社区自研项目免费，无销售分成；对外有偿音频制作、整包或技术接入服务使用专有产品须对应商业授权；Astresonic 客户获得合同约定的项目 Runtime 分发及维护权。团队协作者与独立承包服务商的边界、联合开发/集团范围、转交/续费/历史版本等由正式 EULA 定义；不能只凭技术推断真实用途。

公开协议与 SDK、适配器、测试建议开放；社区独立实现不当然受专有 EULA 约束。第三方库原权利不得被收回；所有使用专有产品的项目强制署名（credits/about、网页页脚或明确项目说明），建议文字 `Audio powered by Audivren — by Astresonic`（最终命名批准后替换）。署名须可见，不仅 JS 注释；NOTICE 独立。禁止运行时弹窗、强制联网、遥测或让已合法发行项目过期静音。

M3 前不做复杂收费后台。发布前 EULA 明示接受与版本记录；免费凭证/付费授权文件用成熟 Ed25519，签名 payload 定义规范化序列化方式、schemaVersion、keyId、licenseId、licensee、tier、scope、issuedAt/expiresAt；签发在独立工具/环境完成，私钥不入 Git、不发送 AI；Compiler 公钥验证，禁止自研加密、禁止把签名码当不可破解 DRM。Runtime 无秘密；授权有效期约束新构建而非已发布播放。人工审核用途声明和争议。计价尚未确定，不写死费率。

美国纯 AI 生成表达可能不获版权保护；符合原创性的人类贡献可能受保护。保留设计决策、人工修改记录、来源与 Git 历史；不得宣称拥有开源部分版权或仅以“所有权”禁止任何人复制不受版权保护的代码。闭源源码、合理保密措施、商标与合同共同管理权利。未来公司承接 IP 需书面安排。Audivren 尚未完成正式商标/近似名称核查，M3 前清查目标市场及类别（软件/技术服务等），法律文本请律师审核。

## 15. AI 工程执行与质量门禁

每个工作包在单独分支执行。先读本文件、AGENTS、ADR、契约和现有测试；列拟改文件、验收编号、依赖影响；实现最小纵向功能；运行命令并记录实际输出；更新 DEV_LOG、API/fixture 与依赖台账。禁止同时重构无关模块、默默升级依赖、修改测试期望来掩盖失败、用空壳/mock 代替生产实现、虚构音质或实测。若构建失败保留证据，最小修复；不可绕过 gate。用户试听确认是独立人工门禁，AI 不得代签。

建议工具链：pnpm + TypeScript strict + Vitest + Playwright；Cargo fmt/clippy/test；esbuild/Vite 构建。WP00 先建立并实际执行根命令：`pnpm install --frozen-lockfile`（初次建立 lockfile 时例外）、`pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build`、`pnpm test:browser`、`pnpm size`、`cargo fmt --all -- --check`、`cargo clippy --workspace --all-targets -- -D warnings`、`cargo test --workspace --locked`。命令尚不存在时先实现脚本，不伪造成功；平台缺失时报告 SKIPPED/NOT RUN 与原因。CI 用固定工具链、真实日志和机器可读报告。安全扫描/许可扫描选成熟工具并锁版本。

文件：AGENTS.md（执行纪律）；DEV_LOG.md（追加记录）；ARCHITECTURE.md / docs/adr/（决策）；DEPENDENCY_POLICY.md / SBOM（许可证）；PROVENANCE.md（第三方来源/人工贡献）；LICENSE/EULA/THIRD_PARTY_NOTICES（分别管理）；docs/public/（SDK、IR、兼容等级）。客户文件和未授权素材禁止默认上传 AI；日志去私钥、token 和绝对路径。输入项目/Bank 不可执行脚本，运行时数值、大小、层级、URL 都需限额。

## 16. 里程碑及 AI 工作包（执行顺序）

M0 仅做技术验证，建议以两周业余投入为复盘门而非交付承诺。先完成 10–20 条合法素材、一个真实 three.js 场景，再于 M0 增加 200 条级资源压力与纯静态高品质音乐测试；只用简陋 HTML 调试面板与最小 CLI，不开发正式 Studio。M1 可视化闭环；M2 扩为真实生产案例与桌面壳；M3 才对外开放；M4 独立批准。所有工作包的完成证据至少含测试命令、实际结果、示例、异常处理、依赖/体积差异、DEV_LOG 和未解决限制。

| WP / 阶段 | 前置 | 具体输出 | 退出标准 |
|---|---|---|---|
| WP00 M0 契约与仓库 | 无 | workspace、Schema、TS/Rust 类型生成、错误码、MockBackend、CI、AGENTS/DEV_LOG | 无 DOM Core 编译；fixture 可解析；最小 CI 跑通 |
| WP01 M0 Buffer | 00 | Core 最小 Event、Web backend、unlock、stop、gain、Bus、Clock、宿主抽象 | 用户手势后真实浏览器出声；stop/close/ended 测试；体积基线 |
| WP02 M0 空间/three | 01 | 3D adapter、Listener/Emitter、衰减、场景例子 | 移动与旋转声像正确；无双重衰减；解绑释放 |
| WP03 M0 媒体/QC | 00 | Rust CLI 导入、编码、解码检查、Loop、报告 | 瞬态/立体声/Loop 金样本；真实听测；版本/许可证据 |
| WP03A M0 资源治理验证 | 01/02/03 | 最小 Bank loader、200 条级合法 fixture、resident/on-demand、LRU/预算预留、Loose/Pack 对比、真机内存报告 | T17；100 次切场景、1h soak；至少实际 Android/iOS 真机记录，缺设备标 NOT RUN 并阻断对应支持声明 |
| WP03B M0 静态音乐验证 | 01/03/03A | 无 Range HTTP fixture、Media direct/Blob 原型、192–320 kbps 样本、真实 Cloudflare 静态部署、部署检查原型 | T18/T19；真实浏览器成功播放、暂停/恢复/清理、高品质人工验收；无 R2/动态 Worker |
| WP04 M1 Compiler/Bank | 01/03/03A/03B | Schema 校验、可达裁剪、ID、缓存、manifest、加载事务、Resource Manager 与静态部署配置 | 可构建 fixture；共享/取消/失败回滚；版本拒绝 |
| WP05 M1 语义 | 01/04 | Random/Sequence/Layer、State/Switch、RTPC、Voice、pause、正式可选 Media 模块 | 黄金用例及真实混音试听；无未实现伪成功 |
| WP06 M1 Studio | 03/04/05 | Tauri UI、工程管理、可视化编辑、实际试听与构建 | 不写 JSON 完成从导入到 three.js 播放 |
| WP07 M2 生产治理 | 04/05/06 | 资源台账、基础 Profiler、诊断、体积门禁、压力/回滚 | 10k post/stop；预算报告；加载竞争测试 |
| WP08 M2 官网集成 | 02/06/07 | 合法真实案例、HTTPS 部署、场景 Bank、QC | 200 条级工程复测（真实案例规模另列）；纯静态官网播放；听测通过 |
| WP09 M2 桌面 | 08 | Tauri 游戏 wrapper、离线资源、EXE/APP 样例 | 真实 Windows/macOS 离线测试；壳尺寸单列 |
| WP10 M3 发布 | 07/08/09 | SDK、公开协议、社区指南、Electron 样例、授权/署名、NOTICE | 陌生测试者接入；许可证/法律审核；可回滚 |
| WP11+ M4 按需 | 单独审批 | 精密静态分块/高级功能、社区桥、Native Host PoC 等各自拆 WP | 不影响官方 Web 版本；独立证据与维护责任 |

M0 决策门：WP00–WP03B 完成，200 条级驻留/峰值、目标音乐无 Range 播放、Loop/QC、真实 three.js 性能有证据后才开始正式 Compiler 与 Studio。缺目标真机、人工听测或真实静态部署时标 NOT RUN/PENDING，不得由 AI 自行宣布 M0 通过；负责人可批准缩小支持范围或补测，不能免除核心无服务器播放目标。M0 原型可丢弃，正式实现不得复制未经审查的临时代码。WP10 只在发布准备充分时启动；Ducking 若进入社区版另设工作包，不把新功能塞入发布任务。M0 若包体不达目标，记录依赖/特性实际收益后调整预算或范围；保留音质和必要安全校验。若某操作系统未测试，则降低支持声明，不伪造兼容结果。

## 17. 自动化测试与可量化验收

预算是初始目标，不代表当前已经达到。统一 KiB/MiB（1024 进制），媒体估算 MB（十进制）。所有计量固定压缩参数和构建入口；报告 raw/minified/gzip/Brotli、动态块、实际首次下载、媒体、manifest、壳与安装依赖。生产 debug 代码与字符串不进入产物，第三方必要许可文本不因体积剥离。

| ID | 验收项目 | 建议通过条件 |
|---|---|---|
| T01 | Core 宿主独立 | 无 DOM/Node globals；MockBackend/VirtualClock 全通过；import 边界检查 |
| T02 | 事件时序 | 固定随机种子、Sequence、Layer 同 atSec；Delay/Stop/Pause 语义符合 fixture |
| T03 | 参数 | RTPC 覆盖、clamp、单位、增益不重复；State/Switch 不重抽已选素材 |
| T04 | 生命周期 | 10,000 次 post/stop 后实例/节点/监听器台账回基线；GC 后趋势无持续增长 |
| T05 | Bank | 并发 load 合并、共享资产、卸载期间解码、404、取消、旧代际、失败回滚、版本冲突 |
| T06 | 音频品质 | 全量自动 QC；关键素材人工听测；PCM 例外与目标浏览器确认 |
| T07 | Loop | 目标浏览器 100 次 Buffer 回绕，无额外断点/累计漂移；实际录音或 offline graph 对照 |
| T08 | 包体 | Micro ≤8 KiB gzip；Standard 累计 ≤16；Spatial +4；three adapter +1；典型 3D 合计 ≤21；无强制 WASM/Node |
| T09 | 性能 | 已加载 postEvent p95 <2ms；32 Voice/8 HRTF 控制更新 p95 <1ms（主线程控制，不是端到端音频延迟） |
| T10 | 网络/内存 | 按 §10.4 配置；默认 Lite 首屏 256 KiB，官网 HQ 1 MiB；移动预算根据实际设备验证；记录冷缓存、弱网、峰值与降级策略 |
| T11 | Web 兼容 | Chromium/Firefox/Safari，Android Chrome/iOS Safari 真机；自动播放拒绝、恢复、退出、音频设备切换 |
| T12 | 桌面离线 | EXE/APP 安装/运行实测；断网加载本地音频；同一 Bank 行为；最小化/恢复/退出；记录 WebView 与壳 |
| T13 | 安全 | 非法路径、超大 manifest、错误 ID、NaN、恶意工程、非法 IPC、无密钥或私人素材泄漏 |
| T14 | 授权 | EULA/署名、有效/篡改/过期 license 测试；已合法发行项目离线运行；依赖许可无缺项 |
| T15 | 发布 | 上一 build 可回滚；兼容版本明确；独立开发者依文档完成接入；公开 fixture 可独立运行 |
| T16 | Native 实验 | 只在 M4：同 fixture、真实音频、独立包体/延迟/RSS、FFI 安全、停止线程；不影响 Web gate |
| T17 | 资源压力（M0） | 200 条级唯一媒体；100 次场景切换、1h soak、10k post/stop；并发/取消/共享/预算不足；managed PCM 不越批准预算，台账回归、实测内存无持续增长；真实渲染 8/16/32/64 Voice 阶梯 |
| T18 | 无 Range 音乐（M0） | 本地 200-only 与真实 CF 静态站；192/256/320 kbps 真样本及回退，direct/Blob 按能力选择；播放、普通循环、pause/resume/stop、弱网/失败/退出，记录首次出声、全曲下载量、Blob 峰值及人工听测；禁止强制 R2/Worker |
| T19 | 静态部署检查 | 边界值 25 MiB/25 MiB+1 byte、20,000/20,001 文件（本地 fixture/元数据单测，不把超额测试文件部署到公网）；检查完整 dist、正确 MIME、相对路径、404 不被 SPA fallback 吞掉、版本更新、无运行时专用服务、桌面断网 |

T17 数据：先做 10–20 条真实金样本，再以合法真实素材或程序生成的不同内容扩至 ≥200 个唯一 targetHash（重复文件不能冒充规模）；代表时长/声道分布并报告。测试共享素材与切场景取消、解码失败和内存预算不足；分开统计加载高峰和稳态，不能把 JS Heap 当整个浏览器音频内存。T18 使用至少一首 3–5 分钟真实合法音乐，包含高频、复杂立体声和尾音；以母版电平匹配听测，至少 Chrome/Firefox/Safari 及 Android/iOS 真机，未测环境标记 NOT RUN。测试网络记录实际下载字节、状态码和是否调用 Worker；记录 playback Promise 与真实听感，不以 canPlayType 或 canplay 单独判成功。

性能测试至少记录设备型号、OS、浏览器/WebView 版本、测试样本数、warmup、冷/热缓存、构建 hash、压缩参数与 p50/p95。用 OfflineAudioContext 做 deterministic PCM/节点调度测试，不能替代真实声卡、HRTF 和移动端测试。Playwright WebKit 不等于 Safari 真机。资源台账只计算中间件掌握的对象与理论 PCM，不能宣称浏览器物理内存完全释放。包体超标需 ADR/批准；质量与安全失败不可静默豁免。

## 18. 首次交给 AI 的任务与发布规则

首次任务只执行 WP00；如果仓库已有代码，先只读盘点并报告现状，再增量改造，不覆盖已有成果。WP00 输出：根目录 README/AGENTS/DEV_LOG，Cargo/pnpm workspace，锁版本，最小 Schema/fixture 与验证器、Core/MockBackend/Clock 骨架、真实测试脚本、依赖准入台账与未解决问题。不要开发 Studio UI、授权服务器、QuickJS 或 Unity 插件。完成后把实际测试与目录、下一工作包建议交给负责人批准。AGENTS.md 是项目持续规则，本文是规格；DEV_LOG 不可覆盖历史记录。

发布物：Studio 安装包/运行指南，CLI/Compiler，Web Runtime、three adapter，HTML5/three.js 示例，Tauri 游戏壳样例与兼容说明，公开 SDK/协议/tests，质量/性能/体积/许可报告，EULA 与署名指南。Native SDK 未批准或未通过时不发布；社区项目标注维护者与已测版本，不承诺官方技术支持。

## 19. 来源与待确认决策

设计来源：原 V1.0《轻量跨端游戏音频中间件_产品与技术设计规格书》（2026-11-29）；V2.0《Astresonic Web 音频中间件实施规格书》（2026-11-30）第 01–15 章。V3.0 保留其业务、媒体 QC、AOT、Web Runtime 与授权治理；新增可移植宿主契约、桌面离线打包、开放跨引擎协议与 Native 技术储备。V3.1 基于 V3.0 及后续资源压力和无 R2 静态部署决策：新增 §9.1–9.2、§10.2–10.4、WP03A/WP03B 与 T17–T19；普通 Media BGM 提前到 P0，精密流式仍 P2。示例契约、预算和工作包是新增实施建议，尚未验证。

技术核对入口（2026-11-30 公开资料；实际采用时锁定版本重新审计）：
- Tauri WebView 版本：https://v2.tauri.app/reference/webview-versions/ ；进程模型：https://v2.tauri.app/concept/process-model/
- Electron 安全：https://www.electronjs.org/docs/latest/tutorial/security/ ；IPC：https://www.electronjs.org/docs/latest/tutorial/ipc
- Rust Web Audio（上游标注 MIT，传递依赖未审计）：https://github.com/orottier/web-audio-api-rs ；Node 绑定：https://github.com/ircam-ismm/node-web-audio-api
- QuickJS / Rust bindings 候选：https://bellard.org/quickjs/ ；https://github.com/DelSkayn/rquickjs （M4 需进一步核对版本/API/许可）
- Unity Web JavaScript 插件：https://docs.unity3d.com/cn/current/Manual/web-interacting-browser-js.html ；原生插件：https://docs.unity3d.com/es/current/Manual/PluginsForDesktop.html
- Godot GDExtension：https://docs.godotengine.org/en/stable/engine_details/engine_api/gdextension/index.html ；JavaScriptBridge：https://docs.godotengine.org/en/stable/classes/class_javascriptbridge.html
- Cloudflare Workers Static Assets 官方费用与 Range 限制：https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/ ；平台限额：https://developers.cloudflare.com/workers/platform/limits/ （2026-11-30 查阅，发布时复核）。
- Web Audio 标准：https://webaudio.github.io/web-audio-api/ ；Opus RFC：https://www.rfc-editor.org/rfc/rfc6716
- 美国版权局 AI Copyrightability：https://www.copyright.gov/ai/ ；OSI：https://opensource.org/osd

待负责人冻结：正式名称/商标、各档授权边界及价格、最低支持浏览器/OS、可接受的桌面壳发行体积、目标场景首包、真实设备预算、是否启动 Native Host、是否允许社区独立原生执行器使用官方商标。其余按本文默认实施，M0 实测可提出 ADR 变更。本文不构成正式法律意见；没有任何性能、商标、原生兼容或工时保证。
