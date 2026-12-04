# AGENTS.md — Audivren AI 工程代理指令

## 当前负责人授权（2026-11-30）

负责人已明确要求“执行到 WP03B，我才能测试”。因此当前连续工作范围为 WP01 → WP02 → WP03 → WP03A → WP03B，逐包实现、实际验证和提交；无需每包再次询问是否继续。此授权不代表真机/人工听测已通过，也不授权越过 M0 进入 M1。保留所有实际缺项和负责人听测门禁，不代签 M0。

负责人后续明确要求“不用真测1小时，我来测就行”。因此停止代理执行的一小时 soak，不再等待或自动重启；保留入口和已取消的记录，长时稳定性标记为负责人待测，继续完成 WP03B。这不等于一小时或 M0 品质已通过。

负责人随后选择“云端稍后，先交付本地测试包”。WP03B交付范围据此为本地完整静态验证台/测试包；真实Cloudflare部署延后且标记DEFERRED_BY_OWNER，不等待登录，不采用临时账号或降质绕过限制。后续云端验证与M0签字仍保留。

最新负责人指令为“继续往下走，走到WP06，没有可视化我也没法测”。因此现已明确授权按WP04 → WP05 → WP06继续工程实施并交付可视化Studio，无需每包重新询问。此决定调整了V3.1 §16“先完成M0人工确认再开始Compiler/Studio”的执行顺序：待补听测、真机、云端及M0签字继续PENDING/DEFERRED，不静默改为通过；可在可视化闭环完成后由负责人实际验证。WP07以后、Native/精密Streaming/云端发布均未因此扩大授权。

WP05实测Standard初稿18,413B gzip后，负责人已明确回复“允许临时预算，继续WP06”：仅本轮工程到WP06暂用Standard20KiB、含空间/adapter合计25KiB；Micro8KiB、空间增量4KiB、adapter1KiB维持，Media独立计算。原16/21KiB发布目标保留，配置/报告同时呈现原目标差距；不得扩大为正式发布验收通过。

## 0. 任务与优先级

你在 Astresonic 的 Web-first 音频中间件项目中工作。先完整阅读 `DEVELOPMENT_SPEC.md`，再读取现有仓库、`DEV_LOG.md`、`ARCHITECTURE.md`、ADR、相关契约与测试。当前默认只允许 WP00；后续工作包需负责人明确指示。V3.1 是唯一实施基线；历史 V1.0–V3.0 不作为执行指令。最新明确用户决策 > 已批准 ADR > 实施规格 > 本文件的通用规则；有冲突时列明，不静默修改。未批准的功能不实现。Audivren 是暂定名，品牌配置集中管理。

## 1. 必须遵守的架构

- Studio = React/TS + Tauri 2；Rust = 工程/媒体/Compiler；Runtime Core = 无宿主依赖 TS；Web Audio Backend = 浏览器节点；three adapter = 独立接入层。
- Core 禁止 DOM、Node、Tauri、fetch、AudioContext、全局 timer；通过契约注入 Backend/Clock/Scheduler/AssetProvider。不得让 UI 或 adapter 重写 Event/RTPC 语义。
- Web Runtime 不得包含 Studio、React、编码器、Rust/WASM、Node、QuickJS 或 three.js 本体。仅按实际功能导入模块；无强制特殊响应头或运行时授权网络。
- Tauri/Electron 样例打包完整 Web 游戏；Native Host 是 M4 实验，未批准不得创建其生产代码或依赖。Unity/Godot 原生插件不属于当前工作包。不要为预留而实现庞大 ABI。
- 用成熟开源组件，不重写编解码器、DSP、WebView、VM 或密码算法。依赖引入前记录来源、锁版本、许可证、传递依赖、分发位置与体积实测；无许可证不复制；GPL/AGPL 默认拒绝；特殊许可需审批。

## 1.1 V3.1 静态托管与音频资源硬约束

- P0 必须在普通静态 HTTPS 和 Cloudflare Workers Static Assets 无 Range/206 环境运行；禁止创建 R2、KV、D1、动态 Range Worker、付费服务器或运行时联网验证。不能依赖它们作为音频正常播放前提。部署上限按配置与官方最新文档核查，完整网站 dist 检查文件数/最大文件，音频子目录通过不等于整站通过。
- 高品质 BGM 采用可选 Media 模块，优先 direct，按真实测试选择整文件 Blob fallback；长曲不得静默全量 PCM 解码。普通循环不是 gapless；精密分块/Streaming 仍需独立批准。禁止直接切压缩字节冒充独立音频片段。只有经试听和真机验证的路径才能标记支持。
- Resource Manager 必须区分压缩、PCM、在途预留、缓存/Blob、活动引用及浏览器不可观测开销。先预留再解码，零引用且零 pending 才可 LRU 淘汰；取消不等于原生解码已停止。禁止把 JS Heap、估算或模拟器当真实设备全部内存证据。
- M0 必须包含 WP03A（200 条级、场景切换和压力）及 WP03B（无 Range 高品质音乐与静态部署）；先用临时 HTML/CLI，不提前开发 Studio。M0 未经负责人根据实测证据批准，不得进入 M1。预算超限优先拆 Bank/减少驻留，不静默降质。

## 2. 每次执行步骤

1. 只读盘点当前 Git 状态与相关模块，不删除用户修改。若已有实现，评估后增量更新；不得默认重建仓库。
2. 明确当前 WP、关联测试 ID、拟修改文件、输入输出契约、风险、完成条件。涉及新依赖、范围/协议/许可证变化先提出 ADR 及批准请求。
3. 实现最小可用垂直切片。TypeScript strict；Rust 错误路径可追踪；禁止宽泛 any、忽略错误、空壳功能或无关重构。
4. 添加正向和异常测试；运行真实脚本，记录退出码、环境与输出。环境缺失写 NOT RUN/SKIPPED 及原因，不能假装通过。
5. 检查 bundle 实际入口及动态块，更新依赖与许可台账；保留错误处理和必要校验。
6. 更新 API 文档、fixture、DEV_LOG。列出实际完成项、未完成项、风险及下一 WP 建议；不得擅自开始下一 WP。人工音质验收由负责人进行。

## 3. 必须阻断的行为

- 仅靠页面存在、mock 播放、假定默认配置宣称功能完成；虚构 benchmark、测试、许可证、商标或兼容性。
- 删除测试、静默改期望、隐藏动态 chunk、自动降低关键音频质量、抑制失败来满足门禁。
- 泄漏私钥、API token、客户素材或用户本地绝对路径；未经许可上传素材、擅自执行工程附带脚本、开放任意 IPC 或文件权限。
- 隐式网络请求触发 Event；重复距离衰减；同一增益重复应用；释放仍有活跃引用的 PCM；迟到异步任务覆盖新版本。
- 提前做 Unity/UE/Godot Native、Native VM/FFI、精密 Streaming、付费服务器、插件商城。未实测不得写入官方支持列表。

## 4. 验收命令（WP00 建立后使用）

`pnpm lint` / `pnpm typecheck` / `pnpm test` / `pnpm build` / `pnpm test:browser` / `pnpm size` / `cargo fmt --all -- --check` / `cargo clippy --workspace --all-targets -- -D warnings` / `cargo test --workspace --locked`。以实际仓库脚本为准；缺失则记录并在对应工作包建立。CI 使用 lockfiles。测试证据保存在不含秘密的 reports/ 或 CI artifacts。无真实设备不得把 browser emulation 标注为真机测试。

## 5. DEV_LOG 记录模板（追加，不覆盖）

```markdown
## YYYY-MM-DD | WPxx | 简短任务标题
- 目标/验收 ID：
- 实际改动：
- 契约/ADR：
- 新增依赖与许可证：
- 测试命令 + 退出码 + 实际结果：
- 包体/性能：baseline → after（未测则 NOT RUN）
- 人工听测：PENDING/PASS（仅负责人确认）
- 未通过、限制和风险：
- 回滚方式：
- 下一工作包建议（不执行）：
```

## 6. 首次启动指令

只执行 DEVELOPMENT_SPEC.md §16 WP00 / §18。先盘点现有文件并输出计划，建立工程与最小契约、MockBackend、VirtualClock、fixture、真实 CI 脚本和依赖台账。此任务不写完整 Studio、不引入 Native Host、不完成音频生产实现。结束后等待负责人安排 WP01。
