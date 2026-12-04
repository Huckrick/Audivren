# ADR 0011: 开源生态审计、核心底层加固与 `ebur128` 离线响度测量引入

- 状态：已采纳（依据负责人 2026-12-01 开源生态研究与底层重构任务指令）
- 日期：2026-12-01
- 关联文档：`docs/AUDIT_AND_ECOSYSTEM_2026.md`、`DEPENDENCY_POLICY.md`、`THIRD_PARTY_NOTICES.md`

## 背景

在完成 WP06 可视化 Studio 闭环后，全仓库源码审计与开源音频生态横向评估（覆盖 16+ 开源项目与 4 款商业中间件公开架构）揭示：

1. Audivren “纯 TS 零 DOM Core + 原生 Web Audio Backend + 可选 HTMLMediaElement 长音乐 + Rust 离线编译/媒体工具链”的总体架构在无 COOP/COEP 静态托管与轻量包体目标下完全成立（Rust/WASM 引擎如 Firewheel/CPAL AudioWorklet 均要求 nightly + `SharedArrayBuffer` + 严格 COOP/COEP，不适配 Web 轻量发布）。
2. 但现有底层实现存在多项高危 P0/P1 缺陷（60Hz RTPC 饥饿、斜坡衔接点击、iOS 解锁挂起、3× Blob 内存拷贝、96k/44.1k Opus 帧断言必败、导入音频破坏保存、Tauri ACL/主线程弹窗缺陷等），且 `crates/media` 缺乏真实广播级响度与 True Peak 质检（当前硬编码 `"truePeak": "NOT MEASURED"`）。

## 决策

1. **Web Runtime 保持零第三方运行时依赖，直接移植成熟开源实战算法**：
   - 从 Tone.js（MIT）移植 `cancelAndHoldAtTime` 特性检测、斜坡终点衔接保护与 Safari HRTF 坐标平滑策略；
   - 从 Howler.js（MIT）与 PixiJS Sound（MIT）移植 1-frame 静音缓冲手势解锁、带超时保护的 `unlock()`、iOS `'interrupted'` 恢复与显式可选 `audioSessionType`；
   - 从 Phaser（MIT）移植 `visibilitychange` 系统暂停与用户手动暂停分离辅助（放在 `host-web`，不污染零 DOM Core）；
   - 结合 Godot 4.3 Web Audio 教训，为 `playbackRate` 增加平滑斜坡并按需挂载 `BiquadFilterNode`。
2. **离线 Rust 媒体工具链 `crates/media` 引入成熟纯 Rust Crate `ebur128`（MIT）**：
   - 上游：`https://github.com/sdroege/ebur128`（`libebur128` 纯 Rust 移植，MIT 许可，零 C 依赖，仅轻量 `bitflags`/`dasp_frame`/`dasp_sample` 传递依赖）；
   - 位置：仅链接于离线 `crates/media`（及其上游 `crates/compiler`、`crates/studio`），**绝不进入 Web Runtime（0 字节 Web 体积）**；
   - 收益：以经过验证的 ITU-R BS.1770-4 / EBU R128 实现替代 `"truePeak": "NOT MEASURED"`，输出准确综合响度（LUFS）、响度范围（LRA）与 4× 过采样真峰值（dBTP），避免自研未经验证的 K 加权与多相插值滤波器。
   - 替代方案评估：`symphonia` 为 MPL-2.0（弱 Copyleft），本阶段暂不引入，仅在未来扩展多格式/RF64 母版输入时另立专项 ADR；`rubato` 保留为后续离线重采样备选。
3. **分阶段实施与可回滚保障**：
   - 以 `baseline/pre-ecosystem-audit-2026-12-01`（`codex/wp06-studio@0d63cb7`）为安全回滚基线，在 `refactor/ecosystem-audit-hardening` 分支按 4 个独立可验证阶段（Web Backend/Host → Runtime Core → Rust Crates/Tauri → Studio UI & 基准测试）提交。
   - 同步刷新 `THIRD_PARTY_NOTICES.md`、`reports/dependencies.json` 与 `reports/sbom.cdx.json`。

## 风险与回滚

- 风险：`crates/media` 新增 `ebur128` 需更新 `Cargo.lock` 并刷新依赖台账；Web Runtime 行为修补需确保全部既有契约与浏览器测试继续通过并新增针对性回归用例。
- 回滚：可按阶段 `git revert` 单阶段提交，或直接切回标签 `baseline/pre-ecosystem-audit-2026-12-01`。
