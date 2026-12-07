# DEV_LOG

## 2026-11-30 | Planning | V3.0 实施规格建立
- 状态：设计完成，尚未执行 WP00；没有构建、代码、性能或音频测试结果。
- 来源：V1.0、V2.0 和后续平台兼容/社区扩展决策。
- 下一步：依 AGENTS.md 执行 WP00，建立契约、仓库及真实测试基线。

## 2026-11-30 | Planning | V3.1 实施规格修订
- 用户决策：官网使用纯静态托管；不引入 R2 或专用音频服务，高品质音乐保留。
- 新增：Resource Manager、预留与峰值预算、加载策略、Cloudflare 静态部署配置、无 Range Media/Blob 路径、WP03A/WP03B、T17–T19。
- 保留：宿主抽象、桌面 Web 离线发行、社区协议、M4 Native 储备；精密流式仍延期。
- 官方资料核对：Cloudflare 免费静态文件上限/请求及 Range 行为；未做实际部署或播放测试。
- 状态：仅规格修订；WP00 仍未执行，所有实现、测试、听测、实机兼容与性能数据 NOT RUN/PENDING。
- 下一步：依 AGENTS.md 只执行 WP00；禁止直接进入 M1 或实现未批准工作包。

## 2026-11-30 | WP00 | 基础工程、数据契约与真实验收
- 目标/验收 ID：按用户明确批准的实施计划完成 WP00；T01 和 T13 的基础部分，T05 的版本/引用契约基础。不标记其他生产验收通过。
- 实际改动：归档原始资料至 references/ui-demo、references/planning-v3.1；迁移前后 335 个文件 SHA-256 一致，保留全部本地历史并选取 v6 截图入库。根规格/AGENTS 生效，原 DEV_LOG 历史保留。
- 工程支持：pnpm/Cargo workspace、strict TS 无 DOM Core、ESLint/AST 边界、Vitest/Playwright、esbuild、固定版本 CI 定义及 pnpm run check 一键验收。Rust 1.100.1 在 .tools 内，Node/pnpm 24.22.3/11.25.0；为本机应用 Node 的签名加载限制补充同版本官方 Node 到 .tools/node，未修改全局 shell。
- 契约/ADR：ADR 0001/0002；Draft 7 单一来源，json-schema-to-typescript 16.0.0 / typify 0.7.0 真实生成 TS/Rust 类型。明确统一 ID、UUID、单位、版本、异步取消/代际、通知隔离及 Backend 所有权。提供 metadata fixture、Rust 有界校验 CLI、MockBackend/VirtualClock/ManualScheduler；未提供 Event/Bank/Media/真实音频空实现。
- 新增依赖与许可证：262 个当前宿主 npm + 锁定 Cargo 依赖条目，SPDX 元数据缺项为 0；精确版本、上游、分发范围、许可证原文快照、哈希及 SBOM 见 reports/dependencies.json、reports/sbom.cdx.json。必要 peer 显式锁定，关闭自动 peer、严格检查；Vite 7.3.8 与 Vitest 5.1.2 兼容，未安装不使用的 MPL CSS。r-efi 选 MIT 分支。10 项发布包未随带许可全文，已列明，发行前复核补齐。
- 测试命令 + 退出码 + 实际结果：pnpm install --frozen-lockfile 退出 0。最终 pnpm run check 退出 0，14 项全部通过，详见 reports/validation.json 与本机 reports/local 脱敏日志；含 lint/typecheck、39 项 TS 测试、2 项真实 Chromium 基础契约测试、build、生成一致性、Rust fmt/clippy（-D warnings）、7 项 Rust 集成测试（含 17 份共享异常/扩展 fixture）、size、依赖、归档和仓库检查。
- 关键修正证据：原生测试模块 initially 被应用内 Node 的 different Team IDs 限制阻断，官方项目内 Node 复测通过；生成器按可达根规范化解决根类型重名；Rust 规范化规格中的空格 semver 比较器及数学整数 JSON 写法，未降低 fixture 期望。浏览器测试通过真实键盘触发，检查 Schema、模块、通知与释放；不作为布局或真实音频验收。
- 安全扫描：pnpm run audit:dependencies 退出 0，npm registry 报告各级漏洞数为 0；RustSec/cargo-audit NOT RUN。基础仓库检查未发现工具链/缓存入库、工作区绝对路径或私钥头；这不是完整秘密扫描认证。
- 包体/性能：WP00 Core raw 3162 bytes / minified 1757 / gzip level9 789 / Brotli q11 695；生产入口无外部 import、动态块、第三方工具或 WASM。Contracts 只有类型，JS raw 0。此为骨架基线，不是 Micro/Standard/Spatial 达标证明，性能与音频质量 NOT RUN。
- Git：main 已保存原始资料基线提交 a7b6a68；WP00 在 codex/wp00-foundation。未创建远程仓库、未推送、未部署。
- 人工听测：PENDING；本工作包无可试听生产音频。
- 未通过、限制和风险：远程 GitHub CI NOT RUN；真实音频、Safari/Android/iOS 真机、200 条资源压力、无 Range 高品质音乐/实际 Cloudflare 部署、M0 人工门禁均 NOT RUN/PENDING；Rust 漏洞扫描及最终发行许可复核待后续完成。其他 npm 平台二进制需按平台再审计。本机 .work 和开发工具不随 Git 克隆。
- 回滚方式：切回 main 资料基线；不会自动删除忽略的 .tools 或本地 .work。原路径恢复可依据归档清单移动回，不执行 git clean。
- 下一工作包建议（不执行）：WP01，以最小 HTML 接入真实 Web Audio Backend，验收用户手势解锁、Buffer/Bus/stop/ended/close 和实际包体。等待负责人安排，当前不进入 WP01 或 M1。

## 2026-11-30 | WP01 | 真实 Buffer 垂直切片

- 目标/验收 ID：T01；T02/T04/T08/T11 的 WP01 子集。负责人授权顺序推进到 WP03B，保留 M0 人工门禁。
- 实际改动：portable BufferEngine；真实 Web Audio Source/Gain/Bus/UserGain；显式有界读取和 decode；原生 ended 释放；Context 所有权；最小 HTML 验证台与自制 WAV 信号。
- 契约/ADR：ADR 0003；空间/滤波改为可选控制扩展，未实现功能不提供成功空方法；M0 API 见 docs/public/BUFFER_M0.md。
- 新增依赖与许可证：无第三方生产依赖；工作区新增 backend-web/host-web/runtime-web，全部 private。测试 WAV 由已提交程序生成，非真实音乐或音质金样本。
- 测试命令 + 退出码：pnpm install --frozen-lockfile（0）；pnpm check --wp=WP01（0），14 项检查全通过，56 TS、7 Rust、7 Chromium。实际报告 reports/WP01/validation.json；WP00 旧报告保留。
- 浏览器证据：Chromium 真实 AudioContext 手势前 AUDIO_LOCKED，手势后 Analyser 有信号；OfflineAudioContext 检查三层增益、淡出和重叠 automation；stop/close/dispose 后自有节点回零。初次失败包括自动化 evaluate 意外授予手势及多 status 定位歧义，改为文档加载时创建 Context、明确定位；未弱化播放门禁。
- 包体：WP00 仅骨架基线 → WP01 真实组装 Micro 5381 B gzip / 4920 B Brotli；无外部依赖、动态块、WASM，低于 8192 B 目标。理论 PCM 与浏览器实际内存严格分开。
- 人工听测：PENDING。Firefox、Safari、Android/iOS 真机、声卡听感、远程 CI：NOT RUN。全局 PCM/共享订阅者预算属 WP03A，长音乐不能走当前 Buffer 准备路径。
- 回滚方式：切回 WP00 提交 0331325；无远程发布或云资源变更。
- 下一工作包：按已授权顺序执行 WP02，真实 three 场景、空间节点、单一衰减与解绑。

## 2026-11-30 | WP02 | 独立空间入口与真实 three 场景

- 目标/验收 ID：WP02；T01/T08/T11 空间子集。仅 M0 原型，不进入正式 Studio。
- 实际改动：portable SpatialScene；原生 equalpower/HRTF Panner 插件；距离/锥形增益单一 Core 所有者；独立 spatial 入口；结构化 three adapter、世界矩阵/单位/归一化/去重更新与解绑；真实 WebGL 场景。
- 契约/ADR：ADR 0004、docs/public/SPATIAL_M0.md；每 Context 同时一个空间 owner；HRTF 默认 8 个物理节点，超限拒绝。2D 无空间节点。
- 新增依赖与许可证：three 0.187.0 / MIT，仅测试和 three 场景宿主；无传递 npm 依赖，未修改，上游许可复制入静态场景及第三方台账。所有音频 SDK 和 adapter 入口不含 three 本体。
- 测试命令 + 退出码：pnpm install --frozen-lockfile（0）；pnpm check --wp=WP02（0）14 项检查通过，60 TS、7 Rust、10 Chromium；pnpm run audit:dependencies（0），npm 无已报告漏洞，RustSec NOT RUN。
- 真实证据：离线左右/监听者旋转翻转正确；距离 1m→2m 振幅比例 0.5（非 0.25）；live 8 HRTF 有 Analyser 信号，第 9 个 VOICE_LIMIT；adapter 解绑后 Voice/Panner/Gain 回零。真实 three 父变换单测及 WebGL 页面通过，截图已检查。自动化浏览器渲染不作为真实 GPU/声卡/移动性能数据。
- 包体：Micro 5624 B gzip；包含 Micro 的空间入口 7425 B，增量 1801 B；adapter 766 B，均在初始预算。Micro metafile 中空间实现贡献为零，无第三方/WASM。真实场景宿主与 SDK 分开。
- 人工听测：PENDING；Safari/Firefox 与 Android/iOS 真机、真实 HRTF 方位听感、远程 CI NOT RUN。
- 回滚方式：切回 WP01 db1fe85，无云部署变更。
- 下一工作包：依已授权顺序进入 WP03，成熟编解码工具、Rust CLI 与真实素材/QC/Loop 金样本。

## 2026-11-30 | WP03 | Rust 媒体 CLI、合法录音与 Loop/QC

- 目标/验收 ID：WP03，T06 自动结构/电平子集与 T07 Buffer Loop；人工品质门禁保留，未据自动测试宣布透明音质。
- 实际改动：crates/media 的有界 WAV/FLAC probe/build；只调用固定 Opus 工具和白名单参数；staging + 原子 Hash 文件发布；参考解码帧/声道/采样率、RMS/峰值/DC/首尾、Loop 边界与源/目标 Hash；相同宿主复现。12 条 Kenney CC0 原始 WAV + stereo/PCM Loop 信号，电平匹配 A/B 页面，100 次真实 OfflineAudioContext 逐采样回绕。
- 契约/ADR：ADR 0005，docs/public/MEDIA_M0.md；输入/PCM 各≤256MiB、1–2声道、8–96kHz、≤10min；路径/符号链接/有损母版/非有限 PCM 拒绝。短敏感 Loop 仅 PCM，Opus+Loop 明确拒绝；原生子进程120s超时。
- 新增依赖与许可证：hound3.5.1/claxon0.4.3 Apache-2.0；sha2 0.10.9 及锁定传递依赖；官方 libogg1.3.6、Opus1.6.1、libopusenc0.3、opusfile0.12、opus-tools0.2，精确 SHA 与许可全文入台账。libopusenc0.3 的官网 development 栏状态明确记录，M0 候选不代替生产质量批准。
- 构建修正：macOS 上旧 configure 的静态链接顺序与嵌套 archive 产生空库，改用 libtool 的 -l 声明和显式目标 Make 变量，原始第三方源码未修改。最初误构建了未用的 GPL opusinfo，许可复核后最终脚本只构建/安装 BSD opusenc/opusdec，旧试验二进制已清理、最终全量重验；归档附带 GPL 原文保留并明确其组件被排除。
- 测试命令 + 退出码：pnpm install --frozen-lockfile（0）；pnpm setup:media（0）；pnpm check --wp=WP03（0），15 项全通过，60 TS、10 Rust、13 Chromium；14 个真实编码/参考解码样本，最大电平变化绝对值约0.076dB。PCM 100 次回绕误差低于1e-6，具体值/工具二进制Hash见 reports/WP03。npm audit退出0；RustSec/原生漏洞专项 NOT RUN。
- 音乐准备：已下载 299.52s Kimiko Ishizaka CC0 Aria FLAC，SHA1 与上游匹配、SHA256固定；实际96kHz stereo/28,753,920帧，Float32 PCM 230,031,360B，仅供 Rust 本地处理。大型母版忽略，不入网页或Git；后续 WP03B 才验证长音乐 direct/Blob。
- 包体：Web Micro 5624B gzip、Spatial7425B、adapter766B，媒体处理工具未进入 ESM；宿主 three 示例约552KiB原始JS，与音频 SDK 分开。
- 人工听测：PENDING；true peak 未测、带宽/复杂混合音质复核待补；Firefox/Safari/Android/iOS 真机/声卡及远程CI NOT RUN。没有音质批准或M0签字。
- 回滚方式：切回 WP02 715da36；项目内工具缓存不自动删除，原始资料和母版不覆盖。
- 下一工作包：按授权进入 WP03A，真实预算预留/共享/取消/LRU、200 唯一资源、压力和1h soak；保留真实设备门禁。

## 2026-11-30 | WP03A | 有界资源、Bank 原型与真实压力

- 目标/验收 ID：T04/T05/T08/T09/T17 的 M0 自动化子集。负责人新增明确要求“不用真测1小时，我来测就行”：已停止代理长测，不等待、不自动重启，长期稳定性由负责人待测，不代签M0。
- 实际改动：portable ResourceManager/M0Banks、原生Voice引用接入；targetHash+profile+Context采样率共享物理decode，独立准备租约/取消/TTL；下载4/解码2；先预留压缩/副本/PCM，稳态/峰值/LRU保护；Bank依赖、幂等load、取消代际/失败回滚、卸载只停止所属实例；独立managed入口。只解释现有IR的Buffer/single/单play子集，未实现语义明确拒绝。
- 契约/ADR：ADR0006，docs/public/RESOURCES_M0.md；默认PCM64/80MiB、encoded16MiB；错误metadata导致的原生过冲单列，不把预算当物理内存保证。Context关闭后拒绝准备缓存成功。纯静态Loose默认，Pack仅独立测试PoC，不进入SDK。
- 新增依赖与许可证：无第三方生产依赖；额外下载固定Playwright配套Firefox/WebKit，仅本地测试工具，不随Web分发。200个唯一目标：12个Kenney CC0录音、188个生成信号，199Opus/1PCM，94mono/106stereo，0.032–4s；压缩5,499,540B、48k理论PCM83,163,528B，故全驻留确实超过默认64MiB。
- 测试命令与退出码：pnpm check --wp=WP03A（0），17项短检查全部通过，73TS、10Rust、17Chromium；含100次场景切换保留8HRTF Loop、10k真实post/stop无网络、8/16/32/64原生声部阶梯、200资源预算不足明确拒绝并回归。pnpm test:compat（0）24项Firefox/WebKit功能检查；额外Context关闭后缓存准备拒绝在两者复验通过，报告单独保存。WebKit不是Safari/iOS真机。
- 实测：本机headless Chromium热触发post p95约0.10ms；32Voice/8HRTF控制调用p95约0.20ms，不是音频端到端延迟/DSP CPU。Loose首Bank媒体81,613B/15请求，Pack整包5,499,540B/1请求；整库正文相等，Pack包含外部cache的保守输入峰值16,498,620B。保留Loose首包优势，不据请求数自动改生产格式。
- 兼容修正：Firefox Listener无对应AudioParam时采用原生即时setPosition/setOrientation，未来调度明确UNSUPPORTED_FEATURE；WebKit原生interrupted映射契约suspended，保持AUDIO_LOCKED门禁。实际跨浏览器复验通过，未删除或掩盖初次失败。
- 包体：Micro5725B gzip、Spatial7684B、managed候选11178B、adapter766B；均低于当前相应预算，正式Standard语义尚未全部实现。
- 长测：一小时命令运行中被负责人要求停止，控制进程/浏览器/本地服务均确认退出；reports/WP03A/soak-1h.json为CANCELLED_BY_USER，短观察不是一小时证据，保留可选入口给负责人。Android/iOS真机、真实Safari、人工音质、长期稳定性与M0确认仍PENDING/NOT RUN。
- 回滚方式：切回WP03 82deab7，不自动清除合法原始素材或忽略缓存；没有云资源变更。
- 下一工作包：按既有授权继续WP03B，真实长音乐direct/Blob、200-only静态路径与完整部署检查；不进入M1。

## 2026-11-30 | WP03B | 独立Media与完整本地静态交付

- 目标/验收ID：T18/T19本地自动化子集；负责人选择“云端稍后，先交付本地测试包”，实际Cloudflare标DEFERRED_BY_OWNER，不将本地200-only替代云端证据。一小时代理测试保持停止。
- 实际改动：独立music入口；HTMLMediaElement/唯一MediaSource→MusicGain→Music Bus→Master→UserGain；direct/有界整文件Blob，真实play Promise、普通loop、暂停/恢复、音频时钟淡出、代际与清理、独立输入/副本/Blob账本，未调用整曲AudioBuffer解码。Rust可显式无损源帧裁剪；273文件完整静态包、Hash版本、MIME/_headers/404、全站限制及ZIP核对。
- 样本：Kimiko Ishizaka CC0的299.52s真实母版；名义192/256/320kbps VBR实际8,175,887/10,481,389/12,789,247B；另有同源同位置20s PCM与三档片段以及1s普通回绕样本。实际平均码率与QC记录保留，母版81,737,255B不入Git/Web。
- 契约/ADR：ADR0007，docs/public/MUSIC_M0.md、docs/OWNER_TESTING.md。单曲Blob16MiB/准备峰值48MiB、取消后等待自有任务释放，释放旧曲后切模式。原生VBR时长可能估计错误，WebKit362.62s与QC299.52s分别记录；以实际播放信号验证短窗口，未承诺全曲尾部/seek/gapless。
- 新增依赖：Wrangler4.169.1 MIT OR Apache-2.0，仅开发部署；workerd仅工具wrapper，未执行postinstall。排除未使用Images的sharp/libvips分支，无新生产依赖。343宿主依赖，0缺SPDX、19缺随包许可全文已明示；npm audit0告警，RustSec/原生专项NOT RUN。
- 命令/结果：冻结安装0；pnpm check --wp=WP03B（0）19项全部通过，74TS、11Rust、22Chromium；8项Firefox/WebKit音乐功能对照通过；另12条三浏览器的20s参考/编码片段短时准备和Analyser信号检查通过。Cloudflare CLI dry-run0，无bindings；pnpm deployment:verify本地0，272可访问文件实收61,526,376B、Hash/MIME逐一匹配，音频Range仍完整200，缺失404/版本正确。完整目录273文件61,526,876B，最大15,360,068B，边界25MiB/+1与20k/+1元数据单测通过。
- 本地包：.tools/audivren-m0-wp03b.zip，54,083,742B/273文件，buildId=m0-5a6b26911ca80ecf6922。package:static首次因Path排序与字符串排序不同而拒绝，修正为比较排序后的相对名称，实际重新打包通过；未绕过Hash/清单检查。原始资料不上传。
- 包体：Micro5871B gzip、Spatial7827B、managed11318B、独立Music7447B、adapter766B。Micro/Spatial/managed的metafile均无Media实现，Web无Rust/WASM/部署工具/three本体。具体raw/min/gzip/Brotli见reports/size-current.json。
- 待验：真实Cloudflare由负责人明确延后；真Safari/Android/iOS、人工音质、全曲末尾、后台/设备切换、长期稳定性及M0签字均未代签。Playwright WebKit仅桌面自动化。代理未创建云资源，未自动开始一小时测试。
- 回滚：切回WP03A 98bf7fb；保留本地合法母版与忽略缓存。无云端变更。
- 最新后续授权：负责人进一步要求“走到WP06，没有可视化我也没法测”。按最新决策继续WP04→WP05→WP06，明确调整先人工M0再开发的顺序；所有未验项保留，不将继续开发视为M0通过。

## 2026-11-30 | WP04 | Rust构建器与通用Bank事务

- 目标/验收：WP04、T01/T05/T13及构建/缓存/版本子集；依据负责人最新授权推进至可视化，ADR0008明确M0未验项保留和执行顺序调整。
- 实际改动：crates/compiler的受限CLI/库；稳定uint32分配和tombstone、CLI原子持久化registry、OS文件锁；遍历Bank事件全部容器分支+dynamicKeep，裁剪未使用资产/声音/事件，生成manifest/Bank/SDK、品牌/许可通知、媒体Hash缓存和预算/静态限制报告；完整staging校验后发布不可变buildId并原子更新current，保留旧版本。
- 资源/契约：审阅并将M0Banks事务抽为通用BankManager，经BankEventEngine注入，兼容适配器不复制引擎。prepareEvent持有所有可能子项，防止早完成子项在慢兄弟准备期间TTL过期；整体准备统一到期，失败/取消/卸载回滚。资源统一ID允许1–4作为非保留正ID，0仍拒绝。Schema可选licenses/RuntimeAsset.trimDb，TS/Rust同源生成；非零trim声明asset-trim必要feature。
- 依赖：未新增第三方版本；现有serde_json1.0.154开启float_roundtrip，修复真实录音QC浮点经缓存后报告Hash漂移。失败用例明确复现后修正，不放宽不可变版本比较。成熟Opus管线增加独立受信toolchainRoot及AtomicBool取消原生child kill/wait，避免执行项目内工具。
- 验证：pnpm check --wp=WP04（0）20项全部通过，77TS、17Rust、22Chromium；额外compiler:verify --fresh（0）3条原始CC0录音Opus首次编码3、重复命中3/编码0、同buildId/文件Hash/registry。6个Rust Compiler用例覆盖全分支/裁剪/重复/重命名/墓碑、取消/失败保留旧指针、源Hash/许可/路径/超限、文件锁/符号链接和完整静态文件计数；多子项慢准备/失败回滚的新增Core用例通过。Rust fmt/clippy无警告，生成一致性、Core无DOM、边界与仓库检查通过。
- 包体：Micro5872B gzip、Spatial7831B、managed11869B、独立Music7448B、adapter766B；均低于当前相应门限。正式Standard语义于WP05引入，未以managed代签完整Standard。每阶段报告/截图分目录保存，保留WP03B旧交付包证据。
- 限制：当前CLI默认scope=audio-only，宿主提供完整HTML/JS才可报告complete-site；未拿音频目录代签整站或three闭环。尚未实现的完整事件/参数执行器不提供伪成功；由WP05接入。云端DEFERRED_BY_OWNER，人工/真机/长期/M0确认仍PENDING；远程CI NOT RUN。
- 回滚：WP03B a89bb14；不删除源素材/历史产物或项目内工具缓存。
- 下一工作包：继续已授权WP05，再进入WP06可视化闭环；无需逐包询问，不进入WP07。

## 2026-12-01 | WP05 | 正式 P0 执行语义与可选 Media

- 实际改动：Schema/TS/Rust 增加 Switch、RTPC bindings、Event Gain/Pitch、Play Loop；Compiler 映射所有分支与必要 feature。纯 Core 实现固定 PRNG/加权 noRepeat/Sequence/Layer/State/Switch、参数覆盖与曲线、动作/Delay、优先级偷声、暂停恢复、generation 和物理引用清理；正式 Standard、空间、Media 组合入口和名称 facade。Web 原生低通/增益/速率，Media 继续 HTMLMediaElement，不整曲解码 PCM。
- 契约：ADR0009 与 docs/public/STANDARD_RUNTIME.md。post 不隐式加载，on-demand/Media 显式准备；音乐独立一槽位账本、共享实例 ID、准备/活动引用和取消；Bank 卸载等真实停止。晚到回调、重复完成/销毁、自动播放拒绝保持可重试准备。
- 依赖：未新增第三方版本；生成一致性及生产边界通过。
- 验证：20项完整检查除一次 Rust 测试临时目录碰撞外通过；并行测试用原子序号修复目录唯一性后 fmt/clippy/test 重新通过，原失败报告保留，validation.json 明记 recheck。89 TS、18 Rust、26 Chromium；另外16项 Firefox/WebKit Standard/Media/原音乐短功能测试通过。原生 OfflineAudioContext 验证 Layer 增益仅相加一次与真实低通；真实用户手势/暂停恢复/Bank Media 清理有证据。不进行一小时 soak。
- 包体：Micro6090B、Standard18781B、Standard空间+adapter21310B gzip（最后构建值见阶段 size.json）；原 Standard16384B目标超出2397B。负责人明确批准到WP06的临时20/25KiB预算，原发布16/21KiB目标继续报告，Media独立计算，未静默扩大发布验收。
- 修复/限制：旧 Compiler 随机 fixture 改为 Buffer 分支，Media 容器仍拒绝；Media Event静态Pitch亦拒绝。最终rate1/16–16、动态Pitch+Loop与多Filter明确限制。自动化不是音质/声卡或真机证据；云端延后、长期/全曲/人工/M0确认仍待负责人。远程CI未运行。
- 回滚：WP04 88a46c4。继续已授权 WP06 可视化 Studio，不进入WP07。

## 2026-12-01 | WP06 | 可视化 Studio、受限编辑宿主与静态 three.js 闭环

- 目标/验收 ID：WP06（不写 JSON 完成导入/示例 → 可视化编辑 → 真实构建 → 同一 Runtime 试听 → 独立静态 three.js 产物播放）；依据负责人授权继续至 WP06，不进入 WP07，保留所有 M0/真机/听测/云端门禁。
- 实际改动：
  - Rust 编辑宿主 `crates/studio`：新增 `ProjectExample`（一键生成基于仓库 CC0 音频的 `Station_01` 完整示例工程，含 Single/Random/Switch、RTPC/State/Switch、Mixer Bus 与 Bank），补齐原子保存、stale revision 拒绝、自动保存与非破坏恢复、峰值缓存及路径穿越防御单测。
  - Tauri 2 桌面壳 `apps/studio-tauri`：白名单 typed IPC、独立 `studio-main` capability、`audivren://` 受限资源协议、原生文件选择器及应用图标 `icons/icon.png`；`cargo clippy --workspace --all-targets -- -D warnings` 与 `cargo test --workspace --locked` 全量通过。
  - Studio UI `apps/studio-ui`：按 v6 深色玻璃基线完成 `style.css`、`icons.tsx`、双 Project Explorer（共享单一 `CommandModel`、Undo/Redo、虚拟列表）、Source 波形与 Loop 区间高亮、Event 动作时间轴、容器编辑器、交互式 RTPC 曲线与实时求值、Mixer 推子台、Bank 成员与真实 Build Report、2D 雷达拖动 + three.js 3D 空间试听（修复 listener 重复绑定）、底部 Transport 与 WP06 真实可观测 Runtime Monitor（不伪造 CPU/流式指标）。
  - 构建与导出：`scripts/build-studio.mjs` 与 `scripts/dev-studio.mjs` 构建 `apps/studio-ui/dist` 与 `.tools/studio-export` 静态 three.js 模板；导出产物纯相对路径静态运行，无需 Studio API 或 Range/206。
- 契约/ADR：ADR 0010；UI 试听与静态导出均调用正式 `@audivren/runtime-web/standard-spatial-media` 与 `@audivren/adapter-three`。
- 新增依赖与许可证：仅限 Studio/开发（未进入任何 Web SDK 入口）：`react` 19.3.1 / `react-dom` 19.3.1 (MIT)、`@types/react` 19.3.3 / `@types/react-dom` 19.3.0 (MIT)、`@tauri-apps/api` 2.13.0 (MIT OR Apache-2.0)、Rust `tauri` 2.13.0 / `rfd` 0.18.0 / `tiny_http` 0.12.0 / `getrandom` 0.4.3（锁定于 `pnpm-lock.yaml` 与 `Cargo.lock`）。
- 测试命令 + 退出码 + 实际结果：
  - `node scripts/build-studio.mjs`（0）：产出 `apps/studio-ui/dist` 与 `.tools/studio-export`。
  - `node scripts/generate.mjs --check`（0）、`eslint packages apps/studio-ui/src apps/studio-ui/export tests scripts examples *.mjs`（0）、`node scripts/check-boundaries.mjs`（0）、全部 8 个 `tsc` 配置（含 `apps/studio-ui/tsconfig.json`）（0）。
  - `node scripts/test.mjs`（0）：14 个测试文件、92 项 TS 测试全部通过（含新增 3 项 `CommandModel` 单元测试）。
  - `node scripts/rust.mjs fmt --all -- --check`（0）、`clippy --workspace --all-targets -- -D warnings`（0）、`test --workspace --locked`（0）：19 项 Rust 测试全部通过（含 `audivren-studio` 与 `audivren-studio-app`）。
  - `node scripts/browser-test.mjs tests/browser/studio.spec.ts`（0，真实 Chromium）：验证一键打开 CC0 示例工程、双 Explorer 同步、Rust 峰值波形渲染、Inspector 编辑与 Undo、2D+3D 空间试听渲染、真实 Compiler 构建（5 资产 + complete-site）、Web Audio 准备/播放（LIVE）、独立打开导出静态 three.js 页面解锁播放并释放，0 控制台错误；桌面截图保存于 `reports/WP06/studio-desktop.png` 并已人工检查。
  - `node scripts/check-repository.mjs`（0）：867 文件，0 卫生告警（同步脱敏清理了 WP05 遗留的本地绝对路径）。
  - `dependencies:report`：因沙箱 PATH 未挂载全局 `pnpm` 而未重刷 JSON 台账（标记 NOT RUN）；现有许可证快照完整保留。
- 包体/性能：Web SDK 生产入口无变动且未引入 React/Tauri/three — Micro 6,090 B、Standard 18,781 B、Standard+Spatial+Adapter 21,310 B、Spatial 增量 1,763 B、Adapter 766 B、可选 Music 7,989 B gzip（均在负责人批准的 WP06 临时工程预算 20/25 KiB 内；原 16/21 KiB 正式发布目标差距继续显式报告）。
- 人工听测：PENDING（负责人现可通过 `pnpm dev:studio` 或 `node scripts/dev-studio.mjs` 启动可视化 Studio 进行实际导入、编排、试听与静态导出验证）。
- 未通过、限制和风险：WP07 Profiler/CPU 遥测未实现（界面已明确标注）；Tauri 桌面打包安装器、真实 Safari/Android/iOS 真机、人工音质门禁、1h 长期稳定性、真实 Cloudflare 云端部署、远程 CI 与 M0 签字均保持 PENDING/DEFERRED_BY_OWNER。
- 回滚方式：切回 WP05 提交 `6fdd58f`；不删除 `.tools` 缓存或用户工程文件。
- 下一工作包建议（不执行）：等待负责人使用 Studio 完成可视化试听与 M0/M1 实测验收后，再决定是否推进 WP07（Profiler 与官网/桌面样例）或先收敛 Standard 包体至 16 KiB 发布目标。

## 2026-12-01 | WP06 | 底层事件动作/声源混音路由与发声限制打通、精简事件蓝图、均衡走带/坐标系监视器及 WP06 本地 Profiler 模式
- 目标/验收 ID：WP06 后端与 Studio 闭环重构（真实协议/Compiler/Runtime 支持 `play.delayMs`/`fadeInMs`、`setGain`、`setState`、`setRTPC` 及 Sound 级 `busId`/`maxInstances`/`cooldownMs`；Explorer 四类对象统一 WorkUnit 1:1 映射；走带去事件下拉改自动跟踪 + 条件显示 State/Switch/RTPC 预设按钮；底部 48%/52% 均衡布局 + 真实坐标系监控图；顶部新增 WP06 真实遥测 `性能分析 (Profiler)` 模式并诚实标注 WP07 待接入指标）
- 实际改动：
  - 协议与代码生成：`packages/contracts/schema/protocol.schema.json` 新增 Sound 级 `busId`/`maxInstances`/`cooldownMs`，`play` 内联 `delayMs`/`fadeInMs`，`stopSelf` 内联 `delayMs`，新增 `setGain`/`setState`/`setRTPC` 动作；重新生成 TS/Rust 契约类型。
  - Rust Validator / Compiler / Studio：`crates/project/src/lib.rs`、`crates/compiler/src/lib.rs` 校验并编译新动作与 Sound 级 Bus/发声限制；`crates/studio/src/lib.rs` 更新 `Station_01` 示例（`WU_Gameplay` ↔ `Bank_Gameplay`、`WU_Atmosphere` ↔ `Bank_Atmosphere`，`sfx.combo_hit` 使用延迟/淡入与 `setGain`）。
  - Runtime Core & Web Audio Backend：`packages/contracts/src/host.ts` 与 `packages/backend-web/src/web-audio.ts` 实现真实 `fadeInMs` 增益淡入；`packages/runtime-core/src/{program,selection,event-engine,media-engine}.ts` 实现内联延迟展开、`setGain`（Bus/Instance）、`setState`、`setRTPC`（按参数 `global`/`emitter`/`instance` 作用域生效）以及 Sound 级 `busId`/`maxInstances`/`cooldownMs` 强制执行。
  - Studio UI：`apps/studio-ui/src/blueprint.tsx` 移除冗余 Event/Bus 块与 Priority 字段，以紧凑 `▶ On Event` 锚点连接 5 类真实动作节点；`apps/studio-ui/src/explorer-tree.tsx` & `model.ts` 打通 `sounds`/`assets`/`events`/`banks` 统一 WorkUnit 1:1 分组与上下文菜单；`apps/studio-ui/src/components.tsx` 升级 `RuntimeCoordinateChart`（Y 轴百分比 + X 轴时间刻度 + 80% 预算参考线）；`apps/studio-ui/src/profiler.tsx` 实现基于 WP06 真实本地 Runtime 可观测状态的 `性能分析` 视图（实时语音图、采集日志、游戏同步面板、全宽监视器），明确将 DSP CPU %、流吞吐、远程 WebSocket 采集标注为 `WP07 待接入`；`apps/studio-ui/src/App.tsx` & `style.css` 实现顶部 `工作台 | 性能分析` 切换、48%/52% 均衡底部停靠栏、自动试听目标 + 条件显示 State/Switch/RTPC 预设条、Sound 级 Bus/MaxVoices/Cooldown 面板。
  - 测试：`tests/conformance/event-engine.test.ts` 新增 2 项真实运行时一致性测试（内联 `delayMs`/`fadeInMs`/`setGain`/`setState`/`setRTPC` 与 Sound 级 `busId`/`maxInstances`/`cooldownMs`）；`tests/browser/studio.spec.ts` 扩展验证 WorkUnit 1:1、精简蓝图、均衡监视器、Profiler 模式并输出 `reports/WP06/studio-{desktop,blueprint,profiler}.png`。
- 契约/ADR：沿用 ADR-0002 / ADR-0010；`protocol.schema.json` 保持 `schemaVersion: 1` 向后兼容（旧 `delay` 动作继续保留支持）。
- 新增依赖与许可证：无新增第三方依赖。
- 测试命令 + 退出码 + 实际结果：
  - `node scripts/generate.mjs --check` → exit 0（TS/Rust 生成物一致）
  - `node scripts/build.mjs` & `node scripts/build-studio.mjs` → exit 0
  - `node scripts/size.mjs` → exit 0（全部工程门禁通过）
  - `node scripts/test.mjs` → exit 0（14 文件 / 96 用例全部通过）
  - `eslint .` + 全部 7 份 `tsc --noEmit` + `node scripts/check-repository.mjs` → exit 0（874 文件，0 卫生违规）
  - `cargo fmt --all -- --check` + `cargo clippy --workspace --all-targets -- -D warnings` + `cargo test --workspace --locked` + `cargo build -p audivren-studio --locked` → exit 0（19 项 Rust 测试通过）
  - `playwright test tests/browser/studio.spec.ts`（`BypassSandbox: true`）→ exit 0（1/1 通过，0 控制台错误，完成 3 张截图肉眼核验）
- 包体/性能：Standard gzip `18,413 B` → `19,490 B`（≤ WP06 临时预算 `20,480 B`，距 `16,384 B` 发布目标差 `+3,106 B`）；Standard+Spatial+Adapter gzip `22,037 B`（≤ `25,600 B`，距 `21,504 B` 差 `+533 B`）；Micro `6,134 B`（≤ `8,192 B`）；Spatial 增量 `1,781 B`；Adapter `766 B`；动态块 0、WASM 0。
- 人工听测：PENDING（仍待负责人通过 Studio 及真机/云端实测验收，不代签 M0/M1）。
- 未通过、限制和风险：
  - 完整 WP07 Profiler（DSP CPU %、浏览器内部媒体流吞吐、外部游戏 WebSocket 远程采集）及官网案例/桌面游戏壳尚未获授权启动，界面中已诚实标注 `WP07 待接入`，无虚假数据。
  - Standard 包体发布目标收敛（16 KiB / 21 KiB）留待后续优化阶段；本地 M0 真机听测与 Cloudflare 云端部署仍为 PENDING / DEFERRED_BY_OWNER。
- 回滚方式：可通过 `git checkout -- packages/ crates/ apps/studio-ui/ tests/ DEV_LOG.md` 回滚本轮未提交变更。
- 下一工作包建议（不执行）：请负责人通过 `./start-studio.command` 打开桌面 Studio 实测新蓝图、Sound 混音/发声限制、走带预设与 Profiler 视图；确认可用并完成 M0/M1 人工验收后，再决定是否授权启动 WP07 或优先优化 Standard 包体体积。

## 2026-12-01 | WP06 | 情境感知工作台标签、全 SVG 图标去 Emoji、真并列/顺序事件蓝图与音频对象级 RTPC/State 绑定
- 目标/验收 ID：按音频中间件真实语义重构：工作台顶部标签随选中对象动态切换（仅事件显示「事件蓝图」，音频显示「音频源 / 层次与属性 + RTPC/State 绑定」）；全量替换 Emoji/粗糙符号为自定义 SVG 图标；前后端完整打通 Play `playMode: 'parallel' | 'sequential'`（独立延迟并列播放 vs 等前一组播完后顺序播放）与音频对象级 `stateOffsets`（State 响应绑定）。
- 实际改动：
  - 协议与代码生成：`packages/contracts/schema/protocol.schema.json` 新增 `play.playMode`（`parallel | sequential`）与 Sound 级 `stateOffsets`（`AuthoringStateOffset` / `RuntimeStateOffset`），重新生成 TS/Rust 契约。
  - Rust Validator / Compiler / Studio：`crates/project/src/lib.rs` 校验 `sound.stateOffsets`（仅限 `state` 参数、值合法且无重复）；`crates/compiler/src/lib.rs` 编译 `playMode` 与 `stateOffsets`；`crates/studio/src/lib.rs` 更新 `Station_01`（`Amb_Station_Hum` 与 `SFX_Impact_Layer` 挂载真实 `stateOffsets`，`sfx.combo_hit` 演示 3 条并行动作 + 等前组播完的顺序 Play）。
  - Runtime Core：`packages/runtime-core/src/{program,selection,event-engine,media-engine}.ts` 实现独立 `pending` 并列延迟队列（暂停/恢复精准冻结）、`waitVoices` 顺序播完触发门控，以及 Sound 级 `stateOffsets` 在启动和 `setState` 切换时的实时增益更新。
  - Studio UI：`apps/studio-ui/src/icons.tsx` 补齐 15+ 枚统一线宽几何 SVG 图标（含 Unreal 风格 Exec 引脚、并列/顺序、音量、切换、链接、目录箭头等），全目录 Emoji 扫描归零；`apps/studio-ui/src/App.tsx` 将工作台顶部重构为情境感知标签栏并新增音频对象专属 `SoundBindingsEditor`（RTPC 曲线绑定 + State 增益响应绑定 + Switch 分支总览）；`apps/studio-ui/src/blueprint.tsx` 按并列纵向泳道 / 顺序横向阶段重绘蓝图，内置并列/顺序双模切换并移除蓝图中误导性的 RTPC/State 绑定入口。
  - 测试：`tests/conformance/event-engine.test.ts` 新增真实并列/顺序 Play（含暂停恢复冻结与播完等待）及 Sound 级 `stateOffsets` 实时更新测试；`tests/browser/studio.spec.ts` 校验情境标签（音频不显示事件蓝图、声音显示 RTPC/State 绑定、事件显示并列+顺序蓝图）并输出 4 张截图。
- 契约/ADR：保持 `schemaVersion: 1` 向后兼容（省略 `playMode` 默认 `parallel`，省略 `stateOffsets` 默认空）。
- 新增依赖与许可证：无新增第三方依赖。
- 测试命令 + 退出码 + 实际结果：
  - `node scripts/generate.mjs --check`、`scripts/build.mjs`、`scripts/build-studio.mjs` → exit 0
  - `node scripts/size.mjs` → exit 0（全部工程门禁通过）
  - `node scripts/test.mjs` → exit 0（14 文件 / **98 用例全通过**）
  - `eslint .` + `tsc -p apps/studio-ui/tsconfig.json --noEmit` + `scripts/check-repository.mjs` → exit 0（875 文件，0 违规；Emoji 扫描 0 命中）
  - `cargo fmt --all -- --check` + `cargo clippy --workspace --all-targets -- -D warnings` + `cargo test --workspace --locked` + `cargo build -p audivren-studio --locked` → exit 0（19 项 Rust 测试通过）
  - `playwright test tests/browser/studio.spec.ts`（`BypassSandbox: true`）→ exit 0（1/1 通过，肉眼核验 4 张截图 `reports/WP06/studio-{desktop,sound-bindings,blueprint,profiler}.png`）
- 包体/性能：Standard gzip `19,490 B` → `20,068 B`（≤ WP06 临时预算 `20,480 B`，距 `16,384 B` 正式发布目标差 `+3,684 B`）；Standard+Spatial+Adapter gzip `22,650 B`（≤ `25,600 B`，距 `21,504 B` 差 `+1,146 B`）；Micro `6,134 B`；动态块 `0`，WASM `0`。
- 人工听测：PENDING（待负责人实测验收）。
- 未通过、限制和风险：Standard 包体目前距 `20,480 B` 临时上限剩余 `412 B`，后续如再扩 Runtime 语义需先做体积优化或代码收敛；WP07 远程 Profiler / 官网案例 / 桌面游戏壳仍未获授权。
- 回滚方式：`git checkout -- packages/ crates/ apps/studio-ui/ tests/ DEV_LOG.md`。
- 下一工作包建议（不执行）：请负责人通过 `./start-studio.command` 实测体验新逻辑与听感，完成后再决定下一阶段目标（WP07 或 Standard 16 KiB 发布体积收敛）。

## 2026-12-01 | WP06 | 蓝图全面重构为纯连线驱动 DAG 执行流（移除按钮切换）
- 目标/验收 ID：响应负责人要求“并列和顺序应该在蓝图连接上体现，别直接做成按钮”，将事件蓝图从按钮模式切换彻底重构为协议级 + 引擎级 + 交互级统一的连线驱动 DAG（有向无环图）模型。
- 实际改动：
  - 协议与代码生成：`packages/contracts/schema/protocol.schema.json` 移除 `play.playMode`，新增 `ActionTrigger`（`{ index, on: "start" | "end" }`），并为所有非 delay `AuthoringAction` / `RuntimeAction` 增加可选连线源 `after?: ActionTrigger`（省略即连接 `On Event` 入口）；重新生成 TS/Rust 契约并通过 `--check`。
  - Rust Validator / Compiler / Studio：`crates/project/src/lib.rs` 校验 `after.index` 越界、自引用、禁止连在 `stopSelf` 下游及 `check_graph` 环检测；`crates/compiler/src/lib.rs` 编译 `after` 至 Runtime Manifest；`crates/studio/src/lib.rs` 将 `Station_01` 样例 `sfx.combo_hit` 升级为 5 节点真实 AAA 音频 DAG（`On Event` 并列触发 `#1 Play` / `#2 Play (+120ms)` / `#3 Set Volume Music -6 dB`，`#2 播完` 青线顺序接续 `#4 Play (+40ms)`，`#4 播完` 青线自动触发 `#5 Set Volume Music 0 dB` 淡回恢复音乐）。
  - Runtime Core：`packages/runtime-core/src/program.ts` 校验 `after` 范围、枚举与无环性；`packages/runtime-core/src/event-engine.ts` 重构为统一 Action DAG 执行器（支持任意扇出/顺序链、节点级语音播完检测 `fireChildren(idx, 'end')`、单分支播完不被并列长音阻塞、暂停/恢复精准冻结各节点延迟定时器，并保留旧 `{ op: 'delay' }` 兼容门控）。
  - Studio Model & Blueprint UI：`apps/studio-ui/src/model.ts` 新增 `wouldCreateActionCycle`、`rewireEventTrigger`、`insertEventActionWired` 与 `deleteEventAction`（删除中间节点自动重映射 `after.index` 并续接下游）；`apps/studio-ui/src/blueprint.tsx` 彻底删除节点内并列/顺序按钮与分裂工具栏，实现 `On Event` 出口引脚、`Play` 双输出引脚（白线 `同时 / On Start`、青线 `播完 / On Finished`）、`Set Volume` 出口引脚、直接拖拽引脚改连（自动高亮合法目标并阻断成环）、拖至空白处弹出新建并连线菜单、按 DAG 拓扑自动排版及精确引脚坐标对齐。
  - 测试：`tests/conformance/event-engine.test.ts` 覆盖纯连线 DAG 并列/顺序执行、并列长音不阻塞独立 `On Finished` 链、暂停恢复冻结、闪避与播完自动恢复、环拒绝；`tests/conformance/studio-model.test.ts` 覆盖连线插入、改连环检测拒绝与删节点下标重映射；`tests/browser/studio.spec.ts` 断言 `.ue-mode-toggle` 为 0、3 条白线并列 + 2 条青线顺序、5 个蓝图节点边界框零重叠并刷新全部截图。
- 契约/ADR：保持 `schemaVersion: 1` 向后兼容（省略 `after` 等价于连接 `On Event`）。
- 新增依赖与许可证：无新增第三方依赖。
- 测试命令 + 退出码 + 实际结果：
  - `node scripts/generate.mjs --check`、`scripts/build.mjs`、`scripts/build-studio.mjs`、`scripts/size.mjs` → exit 0
  - `eslint .` + `tsc -p apps/studio-ui/tsconfig.json --noEmit` + `node scripts/test.mjs` + `node scripts/check-repository.mjs` → exit 0（14 文件 / **99 用例全通过**；876 文件，0 违规）
  - `cargo fmt --all -- --check` + `cargo clippy --workspace --all-targets -- -D warnings` + `cargo test --workspace --locked` + `cargo build -p audivren-studio --locked` → exit 0（19 项 Rust 测试通过）
  - `playwright test tests/browser/studio.spec.ts`（`BypassSandbox: true`，因沙盒禁止本地端口监听）→ exit 0（1/1 通过，含 5 节点边界框零重叠断言，肉眼核查 `reports/WP06/studio-blueprint.png` 与 `reports/WP06/studio-profiler.png`）
- 包体/性能：Standard gzip `20,068 B` → `20,151 B`（≤ WP06 临时预算 `20,480 B`，距 `16,384 B` 原发布目标差 `+3,767 B`）；Standard+Spatial+Adapter gzip `22,737 B`（≤ `25,600 B`，距 `21,504 B` 差 `+1,233 B`）；Micro `6,133 B`；动态块 `0`，WASM `0`。
- 人工听测：PENDING（待负责人实测验收）。
- 未通过、限制和风险：Standard 包体距 `20,480 B` 临时上限剩余 `329 B`；真机/人工听测、Cloudflare 云端部署与 M0 签字仍保持 PENDING/DEFERRED；WP07 未获授权。
- 回滚方式：`git checkout -- packages/ crates/ apps/studio-ui/ tests/ DEV_LOG.md`。
- 下一工作包建议（不执行）：请负责人通过 `./start-studio.command` 启动本地 Studio，实际拖线体验蓝图并列/顺序拓扑与实时试听效果，再决定下一阶段（WP07 或发布体积收敛）。

## 2026-12-01 | WP06 | 蓝图交互与视觉统一优化（默认不连线、自由断线/双向连线、紧凑布局与 UE5 引脚图标）
- 目标/验收 ID：响应负责人要求“连接线不要默认连接、支持断开连线、布局更紧凑合理、连接线与引脚图标重绘、整体风格统一美化、操作简洁方便”，完成协议/引擎/UI 全链路升级。
- 实际改动：
  - 协议与引擎（`unwired` 真实支持）：`packages/contracts/schema/protocol.schema.json` 为所有非 delay `AuthoringAction` / `RuntimeAction` 增加可选布尔字段 `unwired`（与 `after` 互斥，旧工程零破坏），重新生成 TS/Rust 契约；`crates/project/src/lib.rs`、`crates/compiler/src/lib.rs`、`packages/runtime-core/src/{program,event-engine}.ts` 完整实现 `unwired` 校验、编译与运行时静默跳过（未连接节点及其孤岛下游均不触发，全未连接事件安全结束且 0 语音）。
  - Studio 命令模型：`apps/studio-ui/src/model.ts` 扩展 `TriggerSource` 支持 `{ from: 'none' }`，新增 `disconnectOutputPin`，`insertEventActionWired` 默认新建 `unwired: true` 节点，`dropOntoEvent` 拖入素材/声音默认创建未连接 `Play` 节点，`rewireEventTrigger` 支持断开与自由改连，`deleteEventAction` 保留未连接继承语义。
  - 蓝图交互、引脚与紧凑美学：`apps/studio-ui/src/icons.tsx` 重绘去圆框的 UE5/MetaSounds 棱形 Exec 引脚 `IconExecPin`、青色播完双箭头引脚 `IconSeqPin` 与断线图标 `IconUnlink`；`apps/studio-ui/src/blueprint.tsx` 实现新建/拖入默认未连接、连线 16px 宽命中热区 + 悬停/选中中点 `×` 一键断开、双击连线断开、`Alt+点引脚` 断开、`Delete/Backspace` 快捷断开与双向拖线（输出→输入 / 输入→输出、拖离已连输入引脚至空白即断开）；将 `Play/SetVolume/StopSelf` 节点压缩约 40%（`sfx.combo_hit` 默认缩放由 47% 提升至 75%），采用发光渐变贝塞尔连线与暗黑玻璃顶边色条卡片；`apps/studio-ui/src/App.tsx` 与 `style.css` 收紧默认侧栏宽度与单行蓝图顶栏、令蓝图 100% 铺满中间工作区，并修复 `资源管理器 A/B` 顶栏换行对齐。
  - 测试：`tests/conformance/event-engine.test.ts` 新增未连接节点及孤岛下游不执行、全未连接事件安全结束、`unwired+after` 冲突拒绝测试；`tests/conformance/studio-model.test.ts` 新增默认新建未连接、单线断开与整口断开测试；`tests/browser/studio.spec.ts` 新增点击 `+ Play` 验证不自动连线、点击连线中点 `×` 验证立即断开与撤销回滚断言。
- 契约/ADR：保持 `schemaVersion: 1` 向后兼容（省略 `unwired` 默认为 `false`）。
- 新增依赖与许可证：无新增第三方依赖。
- 测试命令 + 退出码 + 实际结果：
  - `node scripts/generate.mjs --check`、`scripts/build.mjs`、`scripts/build-studio.mjs`、`scripts/size.mjs`、`eslint .`、`tsc -p apps/studio-ui/tsconfig.json --noEmit` → exit 0
  - `node scripts/test.mjs` + `node scripts/check-repository.mjs` → exit 0（14 文件 / **100 用例全通过**；876 文件，0 违规）
  - `cargo fmt --all -- --check` + `cargo clippy --workspace --all-targets -- -D warnings` + `cargo test --workspace --locked` + `cargo build -p audivren-studio --locked` → exit 0（19 项 Rust 测试通过）
  - `playwright test tests/browser/studio.spec.ts`（`BypassSandbox: true`，因沙盒禁止本地端口监听）→ exit 0（1/1 通过，肉眼复核 `reports/WP06/studio-blueprint.png` 与 `studio-desktop.png`）
- 包体/性能：Standard gzip `20,151 B` → `20,195 B`（+44 B，≤ WP06 临时预算 `20,480 B`，距 `16,384 B` 原发布目标差 `+3,811 B`）；Standard+Spatial+Adapter gzip `22,786 B`（≤ `25,600 B`）；Micro `6,133 B`；动态块 `0`，WASM `0`。
- 人工听测：PENDING（待负责人实测验收）。
- 未通过、限制和风险：Standard 包体距 `20,480 B` 临时上限剩余 `285 B`；真机/人工听测、Cloudflare 云端部署与 M0 签字仍保持 PENDING/DEFERRED；WP07 未获授权。
- 回滚方式：`git checkout -- packages/ crates/ apps/studio-ui/ tests/ DEV_LOG.md`。
- 下一工作包建议（不执行）：请负责人通过 `./start-studio.command` 实测新版蓝图的自由连线/断线手感与整体布局视觉。

## 2026-12-01 | WP06 | 修复蓝图拖线指针捕获缺陷 + 支持蓝图块原地切换动作类型与节点检查器
- 目标/验收 ID：响应负责人实测反馈“拖入音频自动创建 Play 蓝图块无法直接和上一个蓝图块串联连线，以及直接更改蓝图块属性（变更为停止、设置各类音量等）”，彻底修复拖线命中根因并补齐原地动作转换与选中节点检查器。
- 实际改动：
  - 拖线命中根因修复（`apps/studio-ui/src/blueprint.tsx`）：修复原 `beginOutWire` / `beginInWire` 对视口调用 `setPointerCapture` 导致松手事件被视口拦截、子元素 `onPointerUp` 永不触发的真实交互 Bug；改用图坐标系精确命中检测（`findOutDropTarget` / `findInDropSource`）+ 30px 屏幕半径引脚磁吸锁定与卡片全身落区，双向拖拽（`播完/同时/On Event → 触发` 及 `触发 → 上游引脚`）均在视口 `pointermove / pointerup` 中实时磁吸高亮并稳定落线。
  - 原地节点类型切换与安全拓扑维护（`apps/studio-ui/src/model.ts`、`apps/studio-ui/src/blueprint.tsx`）：新增 `BlueprintActionMode`、`actionModeOf` 与 `CommandModel.convertEventActionType`，支持在每个蓝图块顶栏下拉菜单、节点右键菜单及右侧检查器中将任意节点原地变更为 `Play Sound`、`Set Bus Vol（总线音量）`、`Set Inst Vol（实例音量）`、`Stop Self（停止事件）`、`Set State（切换状态）`、`Set RTPC（设定参数）`；自动保留当前连线与延迟，切至 `Stop Self` 时安全断开下游避免非法 DAG，并补齐 `Set State / Set RTPC` 的卡片内联编辑。
  - 右侧「选中蓝图节点」检查器（`apps/studio-ui/src/App.tsx`、`apps/studio-ui/src/style.css`）：点击任意蓝图节点即在右侧检查器顶部联动展开该节点详情（动作类型切换、防成环触发连线来源下拉、音量快捷预设 `0dB 恢复 / -6dB 闪避 / -12dB / 静音`、淡出预设 `0ms / 120ms / 500ms`、State/RTPC 值调节与快捷断线/删除）。
  - 测试：`tests/conformance/studio-model.test.ts` 新增全类型原地转换与 `StopSelf` 下游安全断线测试；`tests/browser/studio.spec.ts` 新增**真实 Playwright 鼠标指针拖拽回归测试**（从 `#01 播完` 引脚拖鼠串联到新建 `#06` 节点、顶栏原地将 `#06` 由 `Play` 转为 `Bus 音量` 再转为 `Stop Self` 并保持青线不丢、拖离 `#06` 输入引脚至空白断线、撤销回滚）。
- 契约/ADR：沿用 `schemaVersion: 1`，零协议变更与零 Runtime 包体新增。
- 新增依赖与许可证：无新增第三方依赖。
- 测试命令 + 退出码 + 实际结果：
  - `node scripts/build-studio.mjs` + `eslint .` + `tsc -p apps/studio-ui/tsconfig.json --noEmit` → exit 0
  - `node scripts/test.mjs` + `node scripts/check-repository.mjs` → exit 0（14 文件 / **101 用例全通过**；876 文件，0 违规）
  - `playwright test tests/browser/studio.spec.ts`（`BypassSandbox: true`，因沙盒禁止本地端口监听）→ exit 0（1/1 通过，含真实鼠标拖拽连线与原地类型切换断言，肉眼核查 `reports/WP06/studio-blueprint.png`）
- 包体/性能：未改动 `packages/`，保持 Standard gzip `20,195 B`（≤ WP06 临时预算 `20,480 B`）。
- 人工听测：PENDING（待负责人实测验收）。
- 未通过、限制和风险：真机/人工听测、Cloudflare 云端部署与 M0 签字仍保持 PENDING/DEFERRED；WP07 未获授权。
- 回滚方式：`git checkout -- apps/studio-ui/ tests/ DEV_LOG.md`。
- 下一工作包建议（不执行）：请负责人通过 `./start-studio.command` 实测拖入音频后直接磁吸串联连线，以及在节点顶栏/右侧检查器原地变更动作类型的手感。

## 2026-12-01 | WP06 | 全项目代码/耦合深度审计修复 + 蓝图连线删除交互暗黑玻璃风格重塑
- 目标/验收 ID：对全项目各层（Studio Model / Audition Player / App / ExplorerTree / Profiler / Runtime Core / Rust Crates）执行耦合与隐形缺陷系统审计、优化热路径循环与空转开销，并将蓝图连线删除控件从醒目红圆按钮重塑为统一暗黑玻璃风格。
- 实际改动：
  - 蓝图连线删除 UI 重塑（`apps/studio-ui/src/blueprint.tsx`、`apps/studio-ui/src/style.css`）：移除悬停即弹出的红圆 `×` 按钮；悬停连线改为柔和发光高亮不遮挡曲线，仅在点击选中连线后于中点浮现与顶栏/工具栏一致的磨砂暗黑玻璃胶囊（`IconUnlink · 断开`），同时保持双击连线、右键菜单、`Delete/Backspace`、`Alt+点引脚` 与拖离输入引脚拔线等全部零阻力手势。
  - Studio 模型与播放器隐形缺陷修复（`apps/studio-ui/src/model.ts`、`apps/studio-ui/src/player.ts`）：
    - `reorderEventAction` 移动动作后自动建立旧→新下标映射表重映射全部 `after.index`，避免连线错乱；
    - `dropOntoContainer` / `dropOntoBank` 补齐 `wouldCreateSoundCycle` / `wouldCreateBankCycle` 环检测；
    - `setAssetLoadPolicy(..., 'media')` 阻断被多动作事件引用的素材切为 Media，`isMediaEvent` 扫描全部动作，`createEventInWorkUnit` 正确适配 Media 声源；
    - `Audition.previewRawSource` 增加异步代次（`rawGeneration`）防并发竞争与失败/自然播完自动关闭 `AudioContext`，`pause/resume/stop` 按实时句柄状态保护避免 `INSTANCE_ENDED` 误报。
  - Studio UI 耦合与效率优化（`apps/studio-ui/src/App.tsx`、`explorer-tree.tsx`、`profiler.tsx`）：
    - 隔离全局 `Delete/Backspace` 与蓝图视口快捷键，修复蓝图内按 `Delete` 误删整个 Event 的隐形冲突；
    - `App.tsx` 250ms 遥测轮询改为仅在 `player.runtime` 或原始试听活跃时触发，消除空闲态每秒 4 次全树重绘；
    - `save()` 增加 `projectEpoch` 工程代次与 `replace()` 排空队列保护，消除切工程时旧自动保存回写覆盖新 `serverRevision` 的竞态；
    - `findEventForSound` 增加环保护与 `useMemo`，`applyLiveSync` 仅对活跃实例传递 `instanceId`；
    - `explorer-tree.tsx` 使用 `useMemo` 缓存查找表与分组、为递归声音树添加祖先环保护并修复重命名按 `Escape` 被 `onBlur` 误提交；
    - `profiler.tsx` 语音图改为仅展示从 `On Event` 可达的已连线 Play 节点、支持多层嵌套容器递归展开与 `Map` 查找。
  - Runtime Core 引擎修复与热路径无分配优化（`packages/runtime-core/src/event-engine.ts`、`media-engine.ts`）：
    - `postEvent` 先执行入口可达性 BFS，确保未连接（`unwired`）及其孤岛下游绝不推进 Random/Sequence 选音状态或触发就绪失败；
    - `startGroup` 按批次累加同 `soundId` 声部数以严格执行 `maxInstances` 上限，并将 `startGroup`/`maybeFinish` 热路径中的 `[...map.values()]` 展开替换为零分配循环；
    - `MediaEventEngine` 同步支持 `action.unwired` 静默完成。
  - 测试：`tests/conformance/studio-model.test.ts`、`tests/conformance/event-engine.test.ts`、`tests/browser/studio.spec.ts` 新增全套回归断言（含动作重排保线、容器/Bank 环拒绝、未连接节点不推进序列游标、同批次 `maxInstances` 拦截、暗黑玻璃断线胶囊及 `Delete` 键隔离）。
- 契约/ADR：保持 `schemaVersion: 1` 不变，无破坏性变更。
- 新增依赖与许可证：无新增第三方依赖。
- 测试命令 + 退出码 + 实际结果：
  - `node scripts/generate.mjs --check`、`scripts/build.mjs`、`scripts/build-studio.mjs`、`scripts/size.mjs`、`eslint .`、`tsc -p apps/studio-ui/tsconfig.json --noEmit` → exit 0
  - `node scripts/test.mjs` + `node scripts/check-repository.mjs` → exit 0（14 文件 / **102 用例全通过**；876 文件，0 违规）
  - `cargo fmt --all -- --check` + `cargo clippy --workspace --all-targets -- -D warnings` + `cargo test --workspace --locked` → exit 0（19 项 Rust 测试通过）
  - `playwright test tests/browser/studio.spec.ts`（`BypassSandbox: true`，因沙盒禁止本地端口监听）→ exit 0（1/1 通过）
- 包体/性能：Standard gzip `20,195 B` → `20,343 B`（≤ WP06 临时预算 `20,480 B`，距 `16,384 B` 原发布目标差 `+3,959 B`）；Standard+Spatial+Adapter gzip `22,932 B`（≤ `25,600 B`）；Micro `6,134 B`；动态块 `0`，WASM `0`。
- 人工听测：PENDING（待负责人实测验收）。
- 未通过、限制和风险：Standard 包体距 `20,480 B` 临时上限剩余 `137 B`；真机/人工听测、Cloudflare 云端部署与 M0 签字仍保持 PENDING/DEFERRED；WP07 未获授权。
- 回滚方式：`git checkout -- packages/ apps/studio-ui/ tests/ DEV_LOG.md`。
- 下一工作包建议（不执行）：请负责人通过 `./start-studio.command` 体验修复后的整体稳定性与新版蓝图断线风格，并决定后续是否推进体积收敛或 WP07。

## 2026-12-01 | WP06 | 品牌 LOGO 与全平台应用图标（正三角形 + 竖排胶囊 W）设计并实装
- 目标/验收 ID：按负责人视觉要求（正三角形外框 + 中央竖排胶囊棒组成字母 `W`），完成矢量主标志、单色标志、macOS/Windows 桌面端多分辨率图标及 Studio UI / Favicon 全链路接入。
- 实际改动：
  - 品牌矢量源资产：`assets/brand/audivren-logo.svg`（透明底暗黑玻璃高光渐变标）、`assets/brand/audivren-logo-mono.svg`（纯单色矢量标）、`assets/brand/audivren-app-icon.svg`（1024×1024 macOS 圆角暗黑玻璃方底主图标），严格采用 60° 等边三角形与 5 根统一竖向渐变胶囊棒构成清晰 `W` 字形。
  - 图标自动化生成与桌面端配置：`scripts/build-icons.mjs`（零新增依赖，通过 Playwright Chromium 渲染 16–1024px 多分辨率 PNG，内置标准 PNG-in-ICO 与 Apple PNG-in-ICNS 封装，注册为 `package.json` 的 `build:icons`），生成 `apps/studio-tauri/icons/{icon.png,32x32.png,128x128.png,128x128@2x.png,icon.icns,icon.ico}`（`icon.icns` 经 macOS `sips` 校验为 1024×1024 有效 `icns`），并写入 `apps/studio-tauri/tauri.conf.json` 的 `bundle.icon` 列表。
  - Studio UI、Favicon 与后端 MIME：`apps/studio-ui/src/icons.tsx` 新增防 ID 冲突的 `<BrandLogo />` 组件并替换 `App.tsx` 顶栏与 `overlays.tsx` 启动屏/工程中心图标；`scripts/build-studio.mjs` 与 `apps/studio-ui/{index.html,export/index.html}` 接入 `favicon.svg`；`crates/studio/src/lib.rs` 补充 `svg/png/ico` MIME 类型；顺手修复 `components.tsx` 空闲态性能监视器 X 轴刻度的重复 `00:00` 去重。
- 契约/ADR：品牌图标与视觉资源更新，不影响协议契约与 Runtime 包体。
- 新增依赖与许可证：无新增第三方依赖。
- 测试命令 + 退出码 + 实际结果：
  - `node scripts/build-icons.mjs` + `sips -g pixelWidth -g pixelHeight -g format apps/studio-tauri/icons/icon.icns` → exit 0（1024×1024 `icns` 有效，输出品牌预览图 `reports/WP06/brand-logo-preview.png`）
  - `node scripts/build-studio.mjs` + `eslint .` + `tsc -p apps/studio-ui/tsconfig.json --noEmit` + `node scripts/test.mjs` + `node scripts/check-repository.mjs` → exit 0（14 文件 / **102 用例全通过**；886 文件，0 违规）
  - `cargo fmt --all -- --check` + `cargo clippy --workspace --all-targets -- -D warnings` + `cargo test --workspace --locked` + `cargo build -p audivren-studio --locked` → exit 0（19 项 Rust 测试通过，含 `audivren-studio-app` Tauri 图标配置编译）
  - `playwright test tests/browser/studio.spec.ts`（`BypassSandbox: true`）→ exit 0（1/1 通过，肉眼复核 `reports/WP06/brand-logo-preview.png` 与 `reports/WP06/studio-blueprint.png`）
- 包体/性能：未改动 Runtime，保持 Standard gzip `20,343 B`（≤ WP06 临时预算 `20,480 B`）。
- 人工听测：PENDING（待负责人实测验收）。
- 未通过、限制和风险：品牌名称 `Audivren` 与图形仍处于暂定未做商标检索状态；真机/人工听测、云端部署与 M0 签字仍保持 PENDING/DEFERRED。
- 回滚方式：`git checkout -- assets/brand/ apps/studio-tauri/ apps/studio-ui/ crates/studio/ scripts/ package.json DEV_LOG.md`。
- 下一工作包建议（不执行）：请负责人审阅 `reports/WP06/brand-logo-preview.png` 与 Studio 顶栏实装效果，确认是否需要进一步调整三角形圆角/胶囊粗细或配色。


## 2026-12-01 | WP06 | 品牌标识重设计：纯白实心正三角形 + 11 根反相胶囊 W
- 目标/验收 ID：按负责人审美反馈重设计品牌标识（纯白实心正三角形、多于 5 根的竖向胶囊棒组成 `W`、胶囊超出三角形边界处自动呈反相色），并同步更新矢量源文件、浏览器自适应 Favicon、macOS/Windows 桌面图标套件及 Studio 实装。
- 实际改动：
  - 基于单一 `<path fill-rule="evenodd">` 几何 XOR 原理重绘品牌母版：严格 60° 实心纯白正三角形（边长 `52`，高精度微倒角 `0.6u`）与 11 根等宽竖向圆角胶囊棒（`w=2.38, pitch=3.95`）正交反相叠加——三角形内部呈暗色镂空切割，向左右 60° 斜边及底部水平边延伸出的双翼与双谷自动翻转为纯白色；全 11 根均与三角形稳固咬合且无细碎边缘缝隙。
  - 更新 `assets/brand/audivren-logo.svg`、`assets/brand/audivren-logo-mono.svg`、`assets/brand/audivren-app-icon.svg`（1024×1024 暗黑哑光黑曜石 Squircle 规范），新增深浅色标签页均清晰的 `assets/brand/audivren-favicon.svg`。
  - 精简 `apps/studio-ui/src/icons.tsx` 的 `<BrandLogo />` 为零 `useId`/零 `<defs>` 单路径组件；`scripts/build-studio.mjs` 改用 `audivren-favicon.svg` 作为 Studio 与导出模板 Favicon；同步更新 `scripts/build-icons.mjs` 预览图模板。
  - 重新生成 `apps/studio-tauri/icons/{icon.png,32x32.png,128x128.png,128x128@2x.png,icon.ico,icon.icns}` 及 `reports/WP06/brand-logo-preview.png`。
- 契约/ADR：无协议或运行时语义变更；`Audivren` 名称与标识仍属暂定品牌（未做商标核查）。
- 新增依赖与许可证：无。
- 测试命令 + 退出码 + 实际结果：
  - `node scripts/build-icons.mjs && /usr/bin/sips -g pixelWidth -g pixelHeight -g format apps/studio-tauri/icons/icon.icns apps/studio-tauri/icons/icon.png`：exit `0`（`1024x1024 icns` 与 `1024x1024 png` 校验通过）。
  - `node scripts/build-studio.mjs && eslint . && tsc -p apps/studio-ui/tsconfig.json --noEmit && node scripts/test.mjs && node scripts/check-repository.mjs`：exit `0`（14 文件 / 102 单测全过，887 仓库文件 0 卫生告警）。
  - `cargo fmt --all -- --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace --locked && cargo build -p audivren-studio --locked`：exit `0`（19/19 Rust 测试通过，含 `audivren-studio-app` 新图标编译检查）。
  - `playwright test tests/browser/studio.spec.ts`：exit `0`（`1 passed (7.5s)`，实机截图 `reports/WP06/studio-blueprint.png` 顶栏新标识清晰无错）。
- 包体/性能：未触及 Runtime 包代码，WP05/WP06 包体数据不变。
- 人工听测：PENDING（负责人后续验证；M0/真机/Cloudflare 状态不变）。
- 未通过、限制和风险：无新增阻断项；若后续进入正式发布，需独立完成品牌商标检索。
- 回滚方式：回退 `assets/brand/*`、`apps/studio-tauri/icons/*`、`apps/studio-ui/src/icons.tsx`、`scripts/build-{icons,studio}.mjs`。
- 下一工作包建议（不执行）：请负责人审阅新版 `reports/WP06/brand-logo-preview.png` 与 `reports/WP06/studio-blueprint.png`，确认视觉定稿或提出微调意见。


## 2026-12-01 | WP06 | 品牌标识比例精调：9 根粗胶囊 W + 缩小 30% 纯白实心正三角形
- 目标/验收 ID：按负责人反馈精调标识疏密与主次比例——改为 9 根更粗的竖向圆角胶囊棒组成 `W`（精确 `4k+1` 对称），并将纯白实心正三角形尺寸缩小约 30%（App Icon 内边长由 `634px` 降至 `452px`，减幅 ~29%），同时保持三角形底角完整不碎裂与三边反相穿出效果。
- 实际改动：
  - 更新 `assets/brand/audivren-logo.svg`、`assets/brand/audivren-logo-mono.svg`、`assets/brand/audivren-favicon.svg`、`assets/brand/audivren-app-icon.svg` 为规范居中 9 胶囊（`w=3.86, pitch=5.60`）与紧凑实心正三角形（`side=41.44`）单一 `fill-rule="evenodd"` XOR 路径。
  - 同步更新 `apps/studio-ui/src/icons.tsx` 的 `<BrandLogo />` 路径与 `scripts/build-icons.mjs` 预览图说明；重新生成 `apps/studio-tauri/icons/{icon.png,32x32.png,128x128.png,128x128@2x.png,icon.ico,icon.icns}` 及 `reports/WP06/brand-logo-preview.png`。
- 契约/ADR：无协议或运行时语义变更；`Audivren` 名称与标识仍属暂定品牌。
- 新增依赖与许可证：无。
- 测试命令 + 退出码 + 实际结果：
  - `node scripts/build-icons.mjs && /usr/bin/sips -g pixelWidth -g pixelHeight -g format apps/studio-tauri/icons/icon.icns apps/studio-tauri/icons/icon.png`：exit `0`（`1024x1024 icns` 与 `1024x1024 png` 校验通过）。
  - `node scripts/build-studio.mjs && eslint . && tsc -p apps/studio-ui/tsconfig.json --noEmit && node scripts/test.mjs && node scripts/check-repository.mjs`：exit `0`（14 文件 / 102 单测全过，887 仓库文件 0 卫生告警）。
  - `cargo fmt --all -- --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace --locked && cargo build -p audivren-studio --locked`：exit `0`（19/19 Rust 测试通过，含 `audivren-studio-app` 新图标编译检查）。
  - `playwright test tests/browser/studio.spec.ts`：exit `0`（`1 passed (7.5s)`，实机截图 `reports/WP06/studio-blueprint.png` 顶栏新标识清晰疏朗）。
- 包体/性能：未触及 Runtime 包代码，WP05/WP06 包体数据不变。
- 人工听测：PENDING（负责人后续验证；M0/真机/Cloudflare 状态不变）。
- 未通过、限制和风险：无新增阻断项；正式发布前需另行完成品牌商标检索。
- 回滚方式：回退 `assets/brand/*`、`apps/studio-tauri/icons/*`、`apps/studio-ui/src/icons.tsx`、`scripts/build-icons.mjs`。
- 下一工作包建议（不执行）：请负责人审阅新版 `reports/WP06/brand-logo-preview.png` 与 `reports/WP06/studio-blueprint.png`，确认视觉定稿。


## 2026-12-01 | WP06 | 品牌标识比例二次精调：正三角形 +20%、9 胶囊 W 整体 -15%
- 目标/验收 ID：按负责人微调要求将正三角形放大 20%（`side: 41.44 → 49.80`）、9 根胶囊 `W` 整体缩小 15%（`w: 3.86 → 3.24, pitch: 5.60 → 4.88`），使全部 9 根胶囊均与正三角形实体稳固咬合（消除外侧独立悬空棒）并同步更新矢量母版、桌面端图标及 Studio 实装。
- 实际改动：
  - 更新 `assets/brand/{audivren-logo.svg,audivren-logo-mono.svg,audivren-favicon.svg,audivren-app-icon.svg}` 与 `apps/studio-ui/src/icons.tsx` 单一 `fill-rule="evenodd"` 路径（App Icon 内三角边长 `568px`、居中 `translate(147.2 144) scale(11.4)`）。
  - 重新生成 `apps/studio-tauri/icons/{icon.png,32x32.png,128x128.png,128x128@2x.png,icon.ico,icon.icns}` 及 `reports/WP06/brand-logo-preview.png`。
- 契约/ADR：无协议或运行时变更；`Audivren` 名称与标识仍属暂定品牌。
- 新增依赖与许可证：无。
- 测试命令 + 退出码 + 实际结果：
  - `node scripts/build-icons.mjs && /usr/bin/sips -g pixelWidth -g pixelHeight -g format apps/studio-tauri/icons/icon.icns apps/studio-tauri/icons/icon.png`：exit `0`（`1024x1024 icns` 与 `1024x1024 png` 校验通过）。
  - `node scripts/build-studio.mjs && eslint . && tsc -p apps/studio-ui/tsconfig.json --noEmit && node scripts/test.mjs && node scripts/check-repository.mjs`：exit `0`（14 文件 / 102 单测全过，887 仓库文件 0 卫生告警）。
  - `cargo fmt --all -- --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace --locked && cargo build -p audivren-studio --locked`：exit `0`（19/19 Rust 测试通过，含 `audivren-studio-app` 新图标编译检查）。
  - `playwright test tests/browser/studio.spec.ts`：exit `0`（`1 passed (7.3s)`，实机截图 `reports/WP06/studio-blueprint.png` 顶栏新标识清晰稳健）。
- 包体/性能：未触及 Runtime 包代码，WP05/WP06 包体数据不变。
- 人工听测：PENDING（负责人后续验证；M0/真机/Cloudflare 状态不变）。
- 未通过、限制和风险：无新增阻断项；正式发布前需独立完成品牌商标检索。
- 回滚方式：回退 `assets/brand/*`、`apps/studio-tauri/icons/*`、`apps/studio-ui/src/icons.tsx`。
- 下一工作包建议（不执行）：请负责人审阅最新 `reports/WP06/brand-logo-preview.png` 与 `reports/WP06/studio-blueprint.png` 确认定稿。


## 2026-12-01 | WP06 | 品牌标识最终精调：正三角形 -5%、9 胶囊三峰齐平与等步长平滑过渡
- 目标/验收 ID：按负责人最终微调意见将正三角形再缩小 5%（`side: 49.80 → 47.30`），9 根竖向圆角胶囊棒实现中央峰（`0`）与左右外峰（`±4`）上下严格齐平，并按等步长线性平滑过渡至双谷（`±4 → ±3 → ±2 → ±1 → 0`，`Δtop=4.6, Δbot=4.8`，零跳跃），同步更新全部矢量母版、桌面端图标及 Studio 实装。
- 实际改动：
  - 更新 `assets/brand/{audivren-logo.svg,audivren-logo-mono.svg,audivren-favicon.svg,audivren-app-icon.svg}` 与 `apps/studio-ui/src/icons.tsx` 单一 `fill-rule="evenodd"` 路径（`w=3.08, pitch=4.48`，三峰等高 `[25.35, 44.25]`，双谷干净穿出底边、三角底角完整连贯）。
  - 重新生成 `apps/studio-tauri/icons/{icon.png,32x32.png,128x128.png,128x128@2x.png,icon.ico,icon.icns}` 及 `reports/WP06/brand-logo-preview.png`。
- 契约/ADR：无协议或运行时语义变更；`Audivren` 名称与标识仍属暂定品牌。
- 新增依赖与许可证：无。
- 测试命令 + 退出码 + 实际结果：
  - `node scripts/build-icons.mjs && /usr/bin/sips -g pixelWidth -g pixelHeight -g format apps/studio-tauri/icons/icon.icns apps/studio-tauri/icons/icon.png`：exit `0`（`1024x1024 icns` 与 `1024x1024 png` 校验通过）。
  - `node scripts/build-studio.mjs && eslint . && tsc -p apps/studio-ui/tsconfig.json --noEmit && node scripts/test.mjs && node scripts/check-repository.mjs`：exit `0`（14 文件 / 102 单测全过，887 仓库文件 0 卫生告警）。
  - `cargo fmt --all -- --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace --locked && cargo build -p audivren-studio --locked`：exit `0`（19/19 Rust 测试通过，含 `audivren-studio-app` 新图标编译检查）。
  - `playwright test tests/browser/studio.spec.ts`：exit `0`（`1 passed (7.3s)`，实机截图 `reports/WP06/studio-blueprint.png` 顶栏新标识平稳利落）。
- 包体/性能：未触及 Runtime 包代码，WP05/WP06 包体数据不变。
- 人工听测：PENDING（负责人后续验证；M0/真机/Cloudflare 状态不变）。
- 未通过、限制和风险：无新增阻断项；正式发布前需另行完成品牌商标检索。
- 回滚方式：回退 `assets/brand/*`、`apps/studio-tauri/icons/*`、`apps/studio-ui/src/icons.tsx`。
- 下一工作包建议（不执行）：请负责人审阅最终版 `reports/WP06/brand-logo-preview.png` 与 `reports/WP06/studio-blueprint.png`；若确认定稿，即可继续后续人工听测/使用验收。


## 2026-12-01 | WP06 | 品牌标识最终定型：+5% 纯白完整正三角形 + 内雕 9 根平滑等长胶囊 W
- 目标/验收 ID：按负责人最新决策将正三角形放大 5%（`side: 47.30 → 49.70`），将 9 根三峰齐平、等步长平滑过渡的竖向圆角胶囊 `W` 完整收敛雕刻于实心正三角形内部（外轮廓保持完整纯粹的 60° 等边三角形），并同步更新矢量源文件、浏览器自适应 Favicon、macOS/Windows 桌面端图标及 Studio 实装。
- 实际改动：
  - 更新 `assets/brand/{audivren-logo.svg,audivren-logo-mono.svg,audivren-favicon.svg,audivren-app-icon.svg}` 与 `apps/studio-ui/src/icons.tsx` 单一 `fill-rule="evenodd"` 负空间路径（`side=49.70`, 9 根等长 `8.80u` 胶囊、`w=2.00, pitch=3.04`, `Δtop=Δbot=2.55`，斜边留白 `2.17u`、底边留白 `2.74u`）。
  - 更新 `scripts/build-icons.mjs` 预览图说明并重新生成 `apps/studio-tauri/icons/{icon.png,32x32.png,128x128.png,128x128@2x.png,icon.ico,icon.icns}` 及 `reports/WP06/brand-logo-preview.png`。
- 契约/ADR：无协议或运行时语义变更；`Audivren` 名称与标识仍属暂定品牌。
- 新增依赖与许可证：无。
- 测试命令 + 退出码 + 实际结果：
  - `node scripts/build-icons.mjs && /usr/bin/sips -g pixelWidth -g pixelHeight -g format apps/studio-tauri/icons/icon.icns apps/studio-tauri/icons/icon.png`：exit `0`（`1024x1024 icns` 与 `1024x1024 png` 校验通过）。
  - `node scripts/build-studio.mjs && eslint . && tsc -p apps/studio-ui/tsconfig.json --noEmit && node scripts/test.mjs && node scripts/check-repository.mjs`：exit `0`（14 文件 / 102 单测全过，887 仓库文件 0 卫生告警）。
  - `cargo fmt --all -- --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace --locked && cargo build -p audivren-studio --locked`：exit `0`（19/19 Rust 测试通过，含 `audivren-studio-app` 新图标编译检查）。
  - `playwright test tests/browser/studio.spec.ts`：exit `0`（`1 passed (7.4s)`，实机截图 `reports/WP06/studio-blueprint.png` 顶栏完整正三角内雕 W 标识极度干净利落）。
- 包体/性能：未触及 Runtime 包代码，WP05/WP06 包体数据不变。
- 人工听测：PENDING（负责人后续验证；M0/真机/Cloudflare 状态不变）。
- 未通过、限制和风险：无新增阻断项；正式发布前需独立完成品牌商标检索。
- 回滚方式：回退 `assets/brand/*`、`apps/studio-tauri/icons/*`、`apps/studio-ui/src/icons.tsx`、`scripts/build-icons.mjs`。
- 下一工作包建议（不执行）：请负责人审阅最新 `reports/WP06/brand-logo-preview.png` 与 `reports/WP06/studio-blueprint.png`。


## 2026-12-01 | WP06 | 品牌标识最终微调：内雕 W 中央峰拉高拉长并平滑呼应三角顶点
- 目标/验收 ID：按负责人收尾建议拉高拉长内雕 9 胶囊 `W` 的中央峰（第 5 根 `0` 由 `[36.0, 44.8]` 升展至 `[27.8, 44.2]`，长度 `16.40u`），相邻第 4/6 根（`±1`）取精确线性中点 `[34.45, 47.05]`（长度 `12.60u`）实现无跳跃过渡，同步更新矢量母版、桌面端图标及 Studio 实装。
- 实际改动：
  - 更新 `assets/brand/{audivren-logo.svg,audivren-logo-mono.svg,audivren-favicon.svg,audivren-app-icon.svg}` 与 `apps/studio-ui/src/icons.tsx` 单一 `fill-rule="evenodd"` 路径。
  - 重新生成 `apps/studio-tauri/icons/{icon.png,32x32.png,128x128.png,128x128@2x.png,icon.ico,icon.icns}` 及 `reports/WP06/brand-logo-preview.png`。
- 契约/ADR：无协议或运行时语义变更；`Audivren` 名称与标识仍属暂定品牌。
- 新增依赖与许可证：无。
- 测试命令 + 退出码 + 实际结果：
  - `node scripts/build-icons.mjs && /usr/bin/sips -g pixelWidth -g pixelHeight -g format apps/studio-tauri/icons/icon.icns apps/studio-tauri/icons/icon.png`：exit `0`（`1024x1024 icns` 与 `1024x1024 png` 校验通过）。
  - `node scripts/build-studio.mjs && eslint . && tsc -p apps/studio-ui/tsconfig.json --noEmit && node scripts/test.mjs && node scripts/check-repository.mjs`：exit `0`（14 文件 / 102 单测全过，887 仓库文件 0 卫生告警）。
  - `cargo fmt --all -- --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace --locked && cargo build -p audivren-studio --locked`：exit `0`（19/19 Rust 测试通过，含 `audivren-studio-app` 新图标编译检查）。
  - `playwright test tests/browser/studio.spec.ts`：exit `0`（`1 passed (7.3s)`，实机截图 `reports/WP06/studio-blueprint.png` 顶栏新标识比例饱满利落）。
- 包体/性能：未触及 Runtime 包代码，WP05/WP06 包体数据不变。
- 人工听测：PENDING（负责人后续验证；M0/真机/Cloudflare 状态不变）。
- 未通过、限制和风险：无新增阻断项；正式发布前需独立完成品牌商标检索。
- 回滚方式：回退 `assets/brand/*`、`apps/studio-tauri/icons/*`、`apps/studio-ui/src/icons.tsx`。
- 下一工作包建议（不执行）：品牌图标已全链路定稿；待负责人开展 Studio 实际使用与听测验证。


## 2026-12-01 | WP06+ | 开源生态审计、ADR-0011 与全栈底层加固重构（Web Backend / Core / Rust / Tauri 2 / Studio UI）
- 目标/验收 ID：按负责人 2026-12-01《Audivren 开源生态研究、技术评估与底层重构任务》指令，建立可回滚基线（`baseline/pre-ecosystem-audit-2026-12-01` @ `0d63cb7`，工作分支 `refactor/ecosystem-audit-hardening`），完成 16+ 开源音频项目与 4 款商业产品公开架构横向调研（权重 30% 现实现 / 70% 成熟开源验证方案），分 5 个独立可验证阶段修复全栈 P0/P1 底层缺陷、引入离线 `ebur128` 广播级响度/真峰值质检、补齐 TS/Rust 回归测试与运行时性能微基准，同时保持现有 Studio UI 视觉风格、交互习惯、蓝图工作流与无特殊响应头静态 Web 定位不变。
- 实际改动：
  - **审计报告与决策文档**：新增 `docs/AUDIT_AND_ECOSYSTEM_2026.md`、`docs/adr/0011-ecosystem-hardening-and-media-dsp.md`。
  - **Stage 1（Web Audio Backend / Host / Three Adapter，`641b57d`）**：移植 Tone.js（MIT）`GainAutomation` `cancelAndHoldAtTime` 与背靠背斜坡插值回退；移植 Howler.js/PixiJS Sound（MIT）1-frame 静音手势解锁、有界 `unlockTimeoutMs`、iOS `'interrupted'` 自动恢复与可选 `audioSessionType`；补齐 `stop()` 缩短活跃淡出与实时 5ms 防爆音、`setRate()` 斜坡平滑、按需延迟创建 `BiquadFilterNode`、`WebSpatialAudio` `voicesByEmitter` `O(voices_on_emitter)` 索引与 `setEmitterAttenuation()`、零拷贝 Blob 媒体路径与中止重试；在 `packages/host-web/src/lifecycle.ts` 新增 Phaser（MIT）风格 `attachPageLifecycle()`（区分系统暂停与用户暂停）；为 6 个包添加 `"sideEffects": false`；修复 `packages/adapter-three` 零缩放对象的零向量朝向回退。
  - **Stage 2（Runtime Core / Runtime-Web，`641b57d`）**：修复 `EventEngine` 60 FPS 连续 `setRTPC()` 定时重置饥饿缺陷（改为脏标记不重置 30Hz 刷新）；修复 `startGroup()` 同步异常原子回滚、`resume()` 绕过冷却且保留 EOF 下游 DAG 触发、上游 `setState`/`setRTPC` 后的惰性 Switch 求值、容器级 `maxInstances`/`cooldownMs` 强校验、离开 `stateOffset` 平滑、全局 `switch`、`validateRuntimeProgram()` 拦截 `NaN`/`Infinity`、`BankManager` 卸载中重加载等待、`MediaEventEngine` 停音拒绝引用计数回收；对内部类采用 ES2022 `#private` 封装兼顾封装性与包体。
  - **Stage 3（Rust Crates & Tauri 2，`282e182`）**：`crates/media` 接入 `ebur128 = "=0.1.11"`（MIT）实现真实 ITU-R BS.1770-4 / EBU R128 综合响度（LUFS）、LRA 与 4× 过采样 True Peak（dBTP），替换 `"truePeak": "NOT MEASURED"`；修复 96k/44.1k 奇数帧 Opus 往返重采样断言、FLAC 头 256 MiB OOM 风险与流式 FLAC 解码、保留工具 `stderr` 诊断、显式记录单声道 Opus 256kbps 有效码率并移除 PCM 路径 256 MiB 克隆；`crates/project` 保留真实 `jsonschema` 错误细节与索引路径并强制 30s Buffer / 3600s Media 时长上限及拦截 `media+loop`/`media+delayMs`；`crates/compiler` 按 BFS 剪枝 `unwired` 节点及孤岛并重映射 `after.index`、消除 O(N_banks) 重复校验、延后 `compile_file` 写盘防失败污染；`crates/studio` 隔离损坏默认工程、盘读前释放 Session 锁、导出含 `favicon.svg` 且防目标在源内递归、恢复时落盘并清理 `autosave.json`、`main.rs` 增加 RAII 连接计数与 `X-File-Name` UTF-8 百分比解码；`apps/studio-tauri` 补齐 `media_import_bytes` ACL、切换 `rfd::AsyncFileDialog` 避开 macOS 主线程崩溃、使用 `resource_dir()` 与异步自定义协议并兼容 Windows WebView2 来源。
  - **Stage 4（Studio UI，`2f4b8ac`）**：修复新导入素材默认许可 `source: 'Local import (unreviewed)'`（消除保存/构建阻断）、`main.tsx` 增加 React `StudioErrorBoundary`、所有标签页试听携带 emitter 上下文（非 3D 标签置于原点以支持 Switch/emitter-RTPC 且不偏摆）、实时混音推子/静音推送 `setBusVolume` + 总线环检测、切换编码/码率自动失效构建缓存、移除 schema 非法的 `keep-playing` 选项、切工程时保护失败保存不锁死用户、删 State 值/改 RTPC 范围级联清理事件动作与状态偏移、防容器/Bank/状态偏移重复或成环、`player.ts` 复用 `AudioContext` 并按 `trimDb+userVolDb` 原始试听、`blueprint.tsx` 新增 `BpNumberInput` 支持流畅输入负数与上限钳制并处理 `onPointerCancel`、`host.ts` 编码 UTF-8 文件名与兼容 Windows WebView2、`export/app.ts` 换用 `FetchAssetProvider` 并加防双击与 `pagehide` 清理、`scripts/build-studio.mjs` 启用生产 `minify: true`（`apps/studio-ui/dist/app.js` 压缩至 `1.1 MB`）、构建报告展示真实 True Peak / LUFS。
  - **Stage 5（测试、基准与台账）**：新增 `tests/conformance/backend-webaudio.test.ts` 与多项 TS/Rust 回归测试（Vitest `102 → 114`，Rust `19 → 23`）；新增 `scripts/bench-runtime.mjs` 与 `reports/bench-runtime.json`；加固 `scripts/dependencies.mjs`（支持无 `pnpm` 时的工作区可达图离线扫描）并刷新 `reports/dependencies.json`、`reports/sbom.cdx.json`、`docs/third-party/licenses/` 与 `THIRD_PARTY_NOTICES.md`。
- 契约/ADR：已采纳 `docs/adr/0011-ecosystem-hardening-and-media-dsp.md`；不破坏 v1 协议格式，保留所有现有 Studio 视觉与蓝图操作习惯。
- 新增依赖与许可证：
  - 新增离线 Rust 依赖 `ebur128 = "=0.1.11"`（MIT）及其传递依赖 `bitflags 1.3.2`（MIT/Apache-2.0）、`dasp_frame 0.11.0` / `dasp_sample 0.11.0`（MIT OR Apache-2.0）；仅用于离线 `crates/media`，Web Runtime 新增依赖 **0 字节**；全仓 692 项活跃依赖零缺失许可元数据、零 GPL/AGPL。
- 测试命令 + 退出码 + 实际结果：
  - `npm run lint && npm run typecheck && npm run test`：exit `0`（边界检查通过，8 套 tsconfig 零错误，Vitest **15 文件 / 114 用例全过**，466ms）。
  - `npm run build && npm run build:studio && npm run build:demo && npm run size`：exit `0`（零外部生产导入，`budgets.passed: true`，`dynamicChunks: []`）。
  - `npm run bench:runtime`：exit `0`（详见下方性能实测与 `reports/bench-runtime.json`）。
  - `npm run media:verify && npm run compiler:verify`：exit `0`（14 组 Kenney CC0/loop 真实 `opusenc`/`opusdec` + `ebur128` 质检通过；编译器缓存与构建通过）。
  - `npm run dependencies:report && npm run repository:check`：exit `0`（692 依赖 0 缺失许可；1,447 文件 0 卫生告警）。
  - `cargo fmt --all -- --check && cargo clippy --workspace --all-targets --locked -- -D warnings && cargo test --workspace --locked && cargo build -p audivren-studio --locked`：exit `0`（Rust **23/23 测试全过**，含 `audivren-studio-app` Tauri 2 编译检查与 96kHz 奇数帧真实 Opus 往返 + 1kHz 正弦 EBU R128 校准测试）。
  - `npm run test:compat`（Firefox Desktop + WebKit Desktop）：exit `0`（**40/40 全过**，41.3s，含 200 资源无 Range 压测、three.js WebGL 空间音频、direct/Blob 音乐、滤波器 RTPC 与 Bank 卸载）。
  - `node scripts/browser-test.mjs --browser=firefox tests/browser/studio.spec.ts` 与 `--browser=webkit`：exit `0`（Firefox 11.3s / WebKit 5.5s 端到端全过，含蓝图拖拽连线、真实编译、试听、Profiler 与静态 three.js 导出，0 console errors）。
  - `npm run test:browser`（本地 macOS `chrome-headless-shell-1255`）：阶段性验证 25/27 通过，但当前宿主 `chrome-headless-shell` 存在间歇性 GPU 子进程崩溃（`icudtl.dat` / `exit_code=5`），如实记录不伪装全过。
- 包体/性能（baseline `0d63cb7` → after）：
  - `micro`：`6,134 B → 6,765 B` gzip（预算 `<= 8,192 B`，PASS）
  - `managed`：`12,155 B → 12,355 B` gzip
  - `standard`：`20,343 B → 20,467 B` gzip（WP05/WP06 临时工程预算 `<= 20,480 B` PASS；较原 16,384 B 发布目标仍超 `+4,083 B`，诚实保留差距）
  - `standardSpatialWithAdapter`：`23,649 B → 23,710 B` gzip（临时工程预算 `<= 25,600 B` PASS；较原 21,504 B 发布目标仍超 `+2,206 B`）
  - `spatialIncrement`：`2,402 B <= 4,096 B`；`adapter`：`780 B → 841 B <= 1,024 B`（含零缩放保护）；`wasmBytes: 0`
  - Studio UI 产物 `apps/studio-ui/dist/app.js`：`~2.1 MB → 1.1 MB`（开启 `minify: true`）
  - Node.js Portable Core 微基准（Apple Silicon arm64，Node v24.22.3，不含真实浏览器音频线程开销）：
    - 60Hz 连续双 RTPC（32 语音 × 1,000 帧）：`total=10.01ms`，`p50=7.625µs`，`p99=60µs`，交付 16,000 次增益 + 16,000 次音高更新（零饥饿）
    - 200 资源 LRU `retain/release/trim`（10,000 次）：`total=43.55ms`，`p50=4.083µs`，`p99=7.958µs`（229,644 ops/s）
    - 32 移动 3D 声源+圆锥衰减（1,000 帧 / 33,000 次运算）：`total=8.44ms`，`p50=7.0µs`，`p99=34.959µs`（3.91M ops/s）
- 人工听测：PENDING（仅负责人通过真实播放设备确认；M0 门禁、真实 iOS/Android 真机实测、1 小时人工长稳、Cloudflare 真实部署与 Godot 实机导出均继续保持 `PENDING / NOT RUN / DEFERRED_BY_OWNER`）。
- 未通过、限制和风险：
  1. `RaMOD`（`github.com/SimonTek27/RaMOD`）公开索引不可访问（404/私有），暂无法审计。
  2. 本地 macOS `chrome-headless-shell` 存在 GPU 子进程间歇崩溃，需在独立完整 Chrome 或 CI Linux 环境复核 Chromium 27/27。
  3. 原 16 KiB / 21 KiB 发布包体目标尚未达成（当前 20.47 KiB / 23.71 KiB），正式发布前需另做包体拆分/裁剪专项。
  4. 尚未执行真机 iOS Safari / Android Chrome / Windows WebView2 实测与人耳音质听测。
- 回滚方式：按阶段 `git revert`（`641b57d` / `282e182` / `2f4b8ac` / Stage 5），或直接切回只读基线标签 `baseline/pre-ecosystem-audit-2026-12-01`（`codex/wp06-studio@0d63cb7`）。
- 下一工作包建议（不执行）：请负责人审阅 `docs/AUDIT_AND_ECOSYSTEM_2026.md` 与 `docs/adr/0011-ecosystem-hardening-and-media-dsp.md`，开展 Studio 实机使用与人工听测；若确认合并 `refactor/ecosystem-audit-hardening`，下一步建议优先规划：(1) Coding Agent 友好的 CLI/Schema 校验与文档入口；(2) 纯 GDScript Godot 4 运行时适配层（不引入 GDExtension 保持 Web 零障碍导出）；(3) 面向 16 KiB 发布目标的 Runtime 包体裁剪。


## 2026-12-01 | WP06–WP10 | Studio 交互/3D/UI 根因修复与最终路线全栈交付（WP07 Profiler/压测 + Godot 4 + CLI/文档 + Showcase + Electron 模板）
- 目标/验收 ID：响应负责人实机使用反馈与最终路线指令，分两次提交完成：(1) 根因修复 Studio 空格键卡顿、按选中对象直接试听、3D 空间声像无方向变化、性能监视器及全部图表拉伸变形与 UI `z-index` 层级规范（提交 `2ddbc47`）；(2) 按免费开源轻量化定位交付剩余路线模块：WP07 零服务端 `BroadcastChannel` 实时遥测/Profiler 预算审计与 10,000 次核心压测、纯 GDScript Godot 4 运行时插件、Coding Agent CLI 与公开协议/SDK 文档、WP08 静态 200-only 交互式 Showcase、WP10 安全 Electron 离线包装模板及发布清单。
- 实际改动：
  - **提交 1（`2ddbc47`，Studio / 3D / UI 缺陷根因修复）**：
    - `packages/backend-web/src/spatial.ts`：修复 `setParamSmooth()` 在 60–120Hz 实时拖动时重复 `cancelScheduledValues` 未锚定当前值导致声像锚回起点的缺陷（改用 `cancelAndHoldAtTime` / 显式锚定再斜坡）；为 3D 点声源 `PannerNode` 设置 `channelCount = 1, channelCountMode = 'explicit'` 解决立体声 SFX（如全部 Kenney 立体声 WAV）左右串扰超过 60% 导致听不出方位变化的问题。
    - `apps/studio-ui/src/player.ts`：统一单持久 `AudioContext` + `ChannelSplitterNode` 双通道 `AnalyserNode`（零分配 L/R dBFS 实时电平采样）、64 项 LRU `AudioBuffer` 缓存（毫秒级二次空格试听）、同 `buildId` 热复用 Runtime 跳过 Bank 重建、支持任意 `Sound/Container`（`single`/`random`/`sequence`/`layer`/`switch` + `stateOffsets` + 总线增益/静音 + 3D 空间直通）免编译试听、`syncSpatial()` 实时同步正式 Runtime 与 3D 直通试听声源/听者偏航。
    - `apps/studio-ui/src/{App.tsx,components.tsx,scene.js,scene.d.ts,style.css}`：重写全局空格快捷键为单次挂载稳定 ref（非输入框内始终 `preventDefault`、忽略 `e.repeat`、移除焦点按钮防空格误触构建/准备），按当前选中资产/声音容器/事件直驱试听且在空间页自动走 3D 声场；`SpatialView` 增配 `HRTF`（默认）/`Equalpower` 切换、听者 Yaw（`-180°..180°`）、声源 `X/Y/Z`、循环试听开关与实时 L/R 立体声电平表；以 `ResizeObserver` 1:1 像素 SVG（`useElementSize`）彻底替换全部图表中的 `preserveAspectRatio="none"` 消除拉伸形变；建立统一无冲突 `z-index` 分层（面板 `isolation: isolate`，HUD/顶栏/弹窗/拖拽遮罩/右键菜单严格递增）。
  - **提交 2（WP07–WP10 最终路线全栈交付）**：
    - **WP07 遥测、预算审计与压测**：`packages/host-web/src/{telemetry.ts,index.ts}` 新增零服务端 `BroadcastChannel('audivren-profiler-v1')` 收发桥（`createProfilerSender`/`createProfilerReceiver`，`"sideEffects": false` 零包体膨胀）；`apps/studio-ui/export/app.ts` 接入 4Hz 遥测与事件上报；`apps/studio-ui/src/{profiler.tsx,App.tsx}` 移除全部 `"WP07 待接入"` 占位，接入远程实时捕获状态、L/R 输出 dBFS、`baseLatency`、诚实标注 `Browser API N/A` 及新增「预算审计」页签（按 Bank 闭包检查 PCM 预算、未使用资产、未连线节点、未审许可）；新增 `scripts/stress-wp07.mjs`（注册 `stress:wp07`）与 `tests/conformance/telemetry.test.ts`，输出真实压测报告 `reports/WP07/stress.json`。
    - **Godot 4 运行时插件**：新增 `adapters/godot/addons/audivren/{plugin.cfg,plugin.gd,audivren_runtime.gd,audivren_emitter_3d.gd,audivren_listener_3d.gd}` 与 `adapters/godot/README.md`（HTML5 导出经 `JavaScriptBridge` 委托至 Web Audio 运行时零 COOP/COEP 依赖，桌面/移动端以纯 GDScript 池化 `AudioStreamPlayer`/`AudioStreamPlayer3D` 执行 v1 Event/容器/RTPC/State/Bus/Bank 闭包）。
    - **Coding Agent CLI 与公开文档**：新增 `scripts/audivren-cli.mjs`（注册 `audivren`，输出严格 JSON，支持 `inspect`/`audit`/`validate`/`build`/`scaffold <web|godot>`/`schema`）；新增 `docs/SDK_QUICKSTART.md`、`docs/CODING_AGENT_GUIDE.md`、`docs/PUBLIC_PROTOCOL.md`。
    - **WP08 Showcase / WP10 Electron 模板与发布文档**：新增 `examples/showcase/{index.html,style.css,main.js}` 与 `scripts/build-showcase.mjs`（注册 `build:showcase`，生成通过 Rust `audivren-project` 与 TS `validateRuntimeProgram` 双校验的静态 200-only 交互演示站点 `.tools/showcase-site/`）；新增 `examples/desktop-electron/{package.json,main.mjs,README.md}`（`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`、自定义 `audivren://app/` 路径穿越防护离线包装模板）；新增 `docs/DESKTOP_PACKAGING.md` 与 `docs/RELEASE_CHECKLIST.md`（明确不引入商业授权/DRM crate `crates/license` 以契合免费开源定位）。
- 契约/ADR：保持 `schemaVersion: 1` 不变；`packages/host-web` 增量导出零副作用遥测辅助接口；不创建未批准的 M4 Native C++/QuickJS/FFI 或商业 DRM 模块。
- 新增依赖与许可证：无新增工作区第三方依赖（`examples/desktop-electron/package.json` 为独立示例模板，不改动根目录 `pnpm-lock.yaml`）。
- 测试命令 + 退出码 + 实际结果：
  - `npm run lint && npm run typecheck`：exit `0`（全仓含 `examples/showcase`、`examples/desktop-electron` 与边界检查零错误；8 套 tsconfig 零错误）。
  - `npm run test`：exit `0`（Vitest **16 文件 / 116 用例全过**，含新增 `telemetry.test.ts`）。
  - `npm run build && npm run build:studio && npm run build:showcase && npm run size`：exit `0`（`budgets.passed: true`，`.tools/showcase-site/` 构建完成）。
  - `npm run audivren -- schema / inspect / audit / validate project / validate manifest .tools/showcase-site/manifest.json / validate bank .tools/showcase-site/banks/showcase.json` + `validateRuntimeProgram`：exit `0`（Rust 与 TS 校验器双通过）。
  - `npm run stress:wp07`：exit `0`（详见 `reports/WP07/stress.json`：10,000 次 `postEvent/stop/pause/resume/setRTPC` 耗时 `36.62ms` / `273,069 cycles/s`，0 声部/引用/定时器泄漏；200 轮并发 Bank 加载/卸载/准备竞态耗时 `12.38ms`，终态 `steadyPcm=0, bankPins=0, decodedAssets=0, leakedTimers=0`）。
  - `cargo fmt --all -- --check && cargo clippy --workspace --all-targets --locked -- -D warnings && cargo test --workspace --locked`：exit `0`（Rust **23/23 测试全过**）。
  - `npm run repository:check`：exit `0`（1,470 文件，0 卫生违规，无本地绝对路径或私钥泄漏）。
- 包体/性能（`2ddbc47` → 本次）：
  - `micro`：`6,765 B` gzip（≤ `8,192 B` PASS）
  - `standard`：`20,467 B → 20,468 B` gzip（≤ WP05/WP06 临时预算 `20,480 B` PASS；`telemetry.ts` 经 tree-shaking 零侵入；距原 `16,384 B` 发布目标仍超 `+4,084 B`）
  - `standardSpatialWithAdapter`：`23,789 B` gzip（≤ `25,600 B` PASS；`spatialIncrement: 2,480 B <= 4,096 B`；`adapter: 841 B <= 1,024 B`；`wasmBytes: 0`）
- 人工听测：PENDING（待负责人通过耳机实测 3D `HRTF`/`Equalpower` 方位变化、空格秒响试听及完整 Studio 体验；不代签 M0）。
- 未通过、限制和风险（诚实列出，不静默越过）：
  1. 人工音质与 3D 听感验收、1 小时真实长稳仍为 `PENDING`（由负责人执行）。
  2. iOS Safari / Android Chrome / Windows WebView2 真机测试、Godot 4 编辑器实际导入导出测试、macOS/Windows 桌面端打包安装器测试均标记 `NOT RUN`。
  3. Cloudflare Workers Static Assets 真实云端部署保持 `DEFERRED_BY_OWNER`。
  4. Standard 16 KiB / 含空间 21 KiB 正式发布包体目标与暂定名 `Audivren` 商标检索仍为发布前待办（见 `docs/RELEASE_CHECKLIST.md`）。
- 回滚方式：`git revert` 本次提交或回退至 `2ddbc47` / `baseline/pre-ecosystem-audit-2026-12-01`。
- 下一工作包建议（不执行）：当前路线工程实现已全部落盘并完成自动化闭环验证；请负责人实机体验 Studio（空格试听、3D 空间方位、性能图表缩放与 Profiler 预算审计）与 Showcase，按需推进真机实测与 16 KiB 发布收敛。


## 2026-12-01 | WP06–WP07 | 根治播放卡顿/光标跳动、解耦事件试听与构建/采集、修复 Tauri 2 静态前端增量缓存失效
- 目标/验收 ID：响应负责人实机复测反馈（播放时鼠标乱跳卡顿、事件播放触发构建与性能采集），深度定位全部底层架构与渲染缺陷并彻底根治。
- 实际改动：
  - **解耦创作期事件试听与离线构建（`apps/studio-ui/src/player.ts`、`App.tsx`）**：新增完整内存态事件蓝图 DAG 试听引擎 `Audition.previewEvent()`（支持 `unwired` 裁剪、BFS 拓扑、`delay`/`delayMs`/`fadeInMs`/`after(start|end)` 串联、全套容器 `single`/`random`/`sequence`/`layer`/`switch`、RTPC `gain`/`pitch`/`filter` 实时滤波与 `stateOffsets`、Bus 树、`setGain`/`stopSelf`/`setState`/`setRTPC`、`media` 直播元素不整曲解码 PCM、独立 `directUserGain` 音量推子与 3D 空间化）；工作台按空格/点播放试听任意 Asset/Sound/Event **不再触发 `compiler_build`/`opusenc`、不写盘、不置 `busy=true` 禁用按钮**；仅当用户显式点击「准备试听/构建音频包」才执行编译产物 Runtime 验证。
  - **性能采集改为显式按需开关 + 消除根组件 4Hz 全树重绘（`apps/studio-ui/src/App.tsx`、`components.tsx`）**：移除永久 250ms 根 `<App>` `setTick` 轮询；改为 `player.subscribe()` 事件驱动状态更新 + 独立 `<TransportClock />` 子组件；新增显式 `profilingActive`（默认关闭，底部监视器提供「开始采集 / 停止采集」按钮，普通试听不再擅自开启性能采集）。
  - **根治 macOS WKWebView 鼠标跳动与 GPU 过载（`apps/studio-ui/src/style.css`、`blueprint.tsx`、`components.tsx`、`packages/backend-web/src/spatial.ts`）**：
    - 移除 6 个全屏常驻面板与顶栏上的 `backdrop-filter: blur(24px)`（改用高质感实底暗黑玻璃渐变，仅弹窗/右键菜单保留轻度模糊），大幅降低 macOS WindowServer 合成开销；
    - 移除 `blueprint.tsx` 硬编码 `3800×1800` SVG（Retina 下 ~109 MB 纹理）及播放时每帧 CPU 重绘的 `stroke-dashoffset`（`@keyframes ue-flow`）动画，改为紧致动态节点包围盒 SVG 与静态高亮线；
    - `SpatialView` 实时 L/R 电平表由 120fps React `setMeters` + `transition: width` 改为 24fps DOM `ref` + GPU `transform: scaleX()`（0 React 重渲染、0 布局重排），2D 雷达拖动直推 `syncSpatial`/`scene.move` 并按 `rAF` 合并 React 状态；
    - `packages/backend-web/src/spatial.ts` 与 `player.ts` 统一使用 WebKit/WKWebView 兼容的 `AudioParam.setTargetAtTime` 平滑 3D 坐标与听者朝向，消除拖动斜坡竞争与 WebKit Panner 卡死。
  - **修复 Tauri 2 桌面端陈旧前端缓存 Bug（`apps/studio-tauri/build.rs`）**：显式输出 `cargo:rerun-if-changed=../studio-ui/dist/{index.html,app.js,style.css}` 并重新编译 `audivren-studio-app`，根治覆盖更新 `dist/` 后 `cargo run -p audivren-studio-app` 仍沿用旧前端内嵌产物的问题。
  - **浏览器端回归测试（`tests/browser/studio.spec.ts`）**：新增未构建事件按空格试听断言，实测确认 0 次 `compiler_build` 请求且性能监视器保持 `IDLE`。
- 契约/ADR：保持 `schemaVersion: 1` 不变；`packages/backend-web/src/spatial.ts` 净减代码且包体更小。
- 新增依赖与许可证：无。
- 测试命令 + 退出码 + 实际结果：
  - `npm run lint && npm run typecheck && npm run test`：exit `0`（16 文件 / 116 用例全过）。
  - `npm run build && npm run build:studio && npm run size`：exit `0`（`budgets.passed: true`，`spatialIncrement` 降至 `2,438 B` / 降 `42 B`，`standard: 20,468 B`）。
  - `node scripts/browser-test.mjs --browser=webkit tests/browser/studio.spec.ts`（`BypassSandbox: true`，本地端口监听）：exit `0`（1/1 通过，7.0s，0 console errors，含空格零构建/零自动采集回归断言）。
  - `cargo fmt --all -- --check && cargo clippy --workspace --all-targets --locked -- -D warnings && cargo build -p audivren-studio-app --locked`：exit `0`（最新前端已重新内嵌至 Tauri 2 可执行文件）。
  - `npm run repository:check`：exit `0`（1,470 文件，0 卫生违规）。
- 包体/性能：`spatialIncrementMeasured: 2,480 B → 2,438 B`（-42 B），`standardSpatialWithAdapter: 23,789 B → 23,747 B`；Studio 创作期试听主线程轮询降至 0 Hz、Retina 蓝图 SVG 贴图缩减 >90%。
- 人工听测：PENDING（请负责人重启 `./start-studio.command` 实测光标流畅度、空格秒响无构建无采集及 3D 实时声像）。
- 未通过、限制和风险：真机/人耳听测、Cloudflare 部署、Godot 实机导出、桌面端打包与 16 KiB 发布目标仍按 `docs/RELEASE_CHECKLIST.md` 诚实保留。
- 回滚方式：`git revert` 本次提交。
- 下一工作包建议（不执行）：请负责人重新运行 `./start-studio.command` 实机验收修复效果。

## 2026-12-02 | 跨工作包审计评审 | 试听、运行时、工具链与接入一致性

- 目标/验收 ID：负责人要求先审计并评估方案。对应 T01–T05、T08–T15、T17；本次不签署里程碑。
- 基线与改动：从干净的 `45de87106ff4d014868d12edd20ae125244de220` 建立临时构建副本。新增 [审计评审与实施批次](docs/AUDIT_REVIEW_2026-12-02.md)，附本轮逐项复现条件、源码位置、版本及证据范围。生产代码、契约、UI 与依赖无改动。
- 选型依据：抽查了清单内 17 个开源候选的源码和主体许可，重点核对 Tone 参数实现及测试、Howler 卸载 issue/修复、PFA Bank 加载、Kira 平台边界。RaMOD 仓库可读，Cargo 声明 GPL-3.0-or-later。保留 Web/Core/Rust 分层，建议共享事件执行规则与 Rust 工程诊断。未复制第三方源码，未加入新依赖，未变更或批准 ADR。
- 工程复测：本地锁定工具，ESLint、边界、8 个 TS 配置、Vitest（116 项）、Cargo fmt/Clippy/离线 workspace test（23 项）、隔离 build/size、WP07 控制层 10,000 次触发/停止及 200 轮 Bank 竞争均退出 0。13 个 Opus 用例及 1 个 PCM Loop 完成真实媒体 QC。Standard gzip 20,468 B → 20,468 B；Standard-Spatial + adapter 23,747 B → 23,747 B。32 声部 RTPC Node 单轮微基准 p95 15.875 μs。
- 定向复现：即时 State 下游的随机状态倒退；Studio 与导出对零权重防重复的处理不同、暂停后延迟 State 仍执行；CLI 误判权利与 Bank 预算；Showcase 初始化失败、SDK 源码示例 tsc 退出 2；Electron 资源根不合当前 provider 约定；Godot 4.7.2 headless 可初始化，但按名加载数字 Bank 文件失败，未载入 Bank 仍返回事件实例。各试验返回值见评审稿。
- 限制与人工听测：浏览器测试服务监听本地 4173 端口被环境拒绝，启动器退出 1，用例未执行。Godot headless 使用 Dummy 驱动；Web 导出、桌面安装包、移动真机、负责人听测与一小时稳定性仍待验证，云端 DEFERRED_BY_OWNER。
- 回滚与下阶段：本次为两份文档变更，可独立撤回。建议先评审示例/SDK、Core 事务和 CLI 预检修复，再隔离验证共用 Core 的无构建试听。未启动重构。

## 2026-12-02 | 跨工作包维护 | 蓝图、试听、构建与宿主的五批优化

负责人授权执行审计方案、使用模拟验证并保留 Studio 的视觉和交互。随后确认自有源码采用 MIT，允许商用和闭源集成，保留版权及许可声明。实施从 `45de87106ff4d014868d12edd20ae125244de220` 加上当时已有的审计稿和日志开始。适用 T01–T05、T08–T15、T17 的工程侧检查。没有变更工程 schemaVersion、快捷键、蓝图连线、CSS、图标和视图布局。

| 范围 | 发现与实际处理 |
|---|---|
| SDK、Showcase、Web / Electron | SDK 文档示例进入 strict 类型检查。文档加载默认使用完整取消契约。Showcase 的按钮从真实 Rust 构建产物启动，处理初始化重试、Emitter 作用域和句柄清理。Web 脚手架生成可运行的 ESM。离线壳仅在相同的应用来源接受 `audivren://app/`。 |
| Runtime Core | 读取时规划事件图，每次 post 用显式栈遍历。同步分支共用选择事务，延迟回调另开事务。修复随机游标被外层覆盖、深链提前失败，保留失败回滚。Bank 加载复用已校验的图。六包依赖方向与 Core 宿主隔离通过检查。 |
| Rust Compiler、CLI 与 Studio Bank | 共享闭包、结构化权利及预检入口。区分 Bank 自身驻留、含依赖的场景驻留和全部准备，构建后按编码目标哈希核算。Studio 的草稿估算使用相同连线规则。40,000 B 预算用例从 CLI 误报 83,160 B 变为预检/构建均 36,048 B。禁止再分发用例 CLI audit 退出 2、CLI build 退出 1，并提供机器可读错误。 |
| Studio 即时试听 | 共享 Core 容器选择、随机防重复、Sequence、蓝图连线和 RTPC 曲线。补上暂停冻结、停止取消、迟到结果隔离、失败重试、缓存字节上限、等候队列中已过期读取的取消。活动解码最多 2 个，缓存限 32 MiB / 64 项，预留限 80 MiB。数字为编辑器的内部记账，不包含音频设备和浏览器堆外开销。桌面文件导入使用二进制 IPC。 |
| Godot、媒体及分发 | Web 桥等待异步结果并使用真实句柄。现有 Native 插件校验 Bank 所有权、依赖加载和准备，清理池化声部及信号，兼容测试 WAV 的 extensible 头，未支持的 Media / filter 在相关事件上返回失败。QC 将实际测到的 True Peak 与 sample peak 回退分开。macOS 包内置 Studio 静态资源、Opus 工具及许可，发布构建省去调试 source map。 |

**选型及兼容。** 已评估的 17 个开源候选、版本、文件、许可和商业产品公开参考见[源码审计](docs/AUDIT_REVIEW_2026-12-02.md)，决策见 [ADR 0012](docs/adr/0012-audit-and-mit.md)。没有引入新的第三方可执行代码或依赖，两个 lockfile 与基线一致。保留即时母版试听的资源准备与编辑态调度。在同一组 64 个不同源的 Sequence 中，第一次试听只读/解码 1 个源，模拟 PCM 为 19,200 B；完整运行时准备读取 64 个源，计 1,228,800 B。编辑预览和导出仍有各自的传输与声部实现，两者尚无逐采样等价结论。

**验证。** 环境为 macOS arm64、Node 24.22.3 和仓库锁定 Rust 工具链。详细命令、两侧原始采样、测试范围和包哈希见[本轮证据](reports/audit-2026-12-02.json)。

- ESLint / 依赖边界、8 个 TS 配置及 SDK 文档示例、代码生成一致性、Web 和 Studio 构建均退出 0。Vitest 从 116 项增加至 133 项，19 个文件全部通过。Rust fmt、锁定工作区 Clippy 和 Cargo test 退出 0，24 项通过。
- Web Showcase 使用真实编译产物和仅返回 HTTP 200 的内存传输，模拟 Web Audio 验证两个 Switch 分支及 post 无额外取件。Godot 4.7.2 headless 使用 Dummy 驱动，18 个返回值和生命周期断言全部通过。系统证书访问被环境拒绝，该测试仅用本地 PCM。14 个媒体样本完成真实离线编码及参考解码质检。
- 控制层执行 10,000 次 post/stop、200 轮 Bank 竞争，最终声部、引用、定时器、Bank pin 和驻留 PCM 归零。一小时稳定性与人耳听测继续由负责人验收。
- 在同一台机器交错测量基线与改后各五轮，每轮独立取分位数，再取五轮中位数。64 个同步控制动作的 p95 为 59.42 → 8.33 μs；基线无法完成的 10,000 动作链变为 p95 992.58 μs。单素材 Studio 冷试听至模拟源发出 start 的 p95 为 28.25 → 37.79 μs，热试听 9.42 → 9.58 μs，编辑后复用 PCM 为 8.67 → 18.50 μs。32 声部 RTPC 控制帧 p95 为 17.167 → 20.417 μs。新增检查有开销，这些数据不包含真实读盘、解码或声卡延迟。
- gzip 字节为 Micro 6,765 → 6,793，Standard 20,468 → 20,451，Standard Spatial 加 adapter 23,747 → 23,705，独立完整 Media 入口 30,113 → 30,086。临时工程预算通过。与原发布目标 16 / 21 KiB 相比仍超 4,067 / 2,201 B。[包体报告](reports/size-current.json)
- 本地静态整站验证 275 文件、61,597,185 B、最大文件 15,360,068 B，生成离线 ZIP。macOS arm64 的最终 Studio ZIP 为 9,332,216 B；同功能带调试 map 的包为 10,283,917 B。仓库外解压后验证 ad-hoc 签名、1,022 份资源内容、Opus 二进制哈希和版本。使用宿主 CLI Compiler 配合包内数据和编码器成功生成 2 个 Opus、1 个 PCM。此过程没有启动桌面 GUI。
- MIT 正文随第一方 SDK、桌面工具和导出分发。已按标签补齐 Howler、Tone、Phaser、PixiJS Sound 四份历史参考许可。另按 Cargo 发布包的 Git 提交补收覆盖 36 个锁定项的上游许可或声明。692 个依赖均有许可元数据，仍有 40 项缺少独立许可全文，其中包含仅提供上游授权说明的条目及其他平台/开发工具。全图清单不等于当前二进制的链接清单，公开分发需按目标补核。[第三方清单](reports/dependencies.json)

**未验证与后续。** 当前环境拒绝监听 127.0.0.1:4173，Playwright 在用例启动前退出 1。独立启动 Chromium、WebKit、Firefox 也未成功。Godot HTML5 缺导出模板。当前桌面 GUI、Windows/Linux 安装包、macOS 公证、移动设备、真机听感均保留原状态，云部署按负责人要求延期。下一次工程验证可优先复测浏览器手势与恢复、定位编辑修订首次投影及 RTPC 帧开销，并按实际发行二进制补全第三方通知。M0 未签字。

**回滚。** 本机主仓库 Git 元数据为只读。本轮保留工作树改动，在独立本地 Git 副本保存原审计快照和 5 个实施提交，生成 `.tools/packages/Audivren-audit-20261202.zip`。其中有 Git bundle、提交映射及按序的补丁；按说明从 05 到 01 反向应用可回到优化前已有的审计和日志。仓库没有执行远程推送。

## 2026-12-04 | WP06 维护 | Studio 八语言与 MiSans

- 目标/验收 ID：WP06 界面本地化与 T14 第三方字体披露。支持简中、繁中、日语、韩语、英语、巴西葡萄牙语、西班牙语和俄语。
- 实际改动：工程中心和工作台均可打开设置。首次按 BCP 47 匹配系统语言，切换即时生效并保存偏好，兼容旧 `zh` / `en`。六份新增目录覆盖 572 个界面消息键。带参数的提示保留完整句式，工程实体名与技术诊断保留原文。
- 契约与依赖：见 [ADR 0013](docs/adr/0013-studio-localization-and-fonts.md)。Studio 内嵌官方未修改的 MiSans / MiSans TC 4.009 和 MiSans Latin 4.007，协议与署名随包。构建源及文件锁见 [sources.json](apps/studio-ui/fonts/sources.json)。没有新增 npm 或 Cargo 依赖。新机器首次取字体使用 Python 3 标准库，缓存后可离线构建。
- 字形核对：SoundBot 日语以官方通用 MiSans 可变字体为主。本次同版 WOFF2 覆盖全部 463 个日语目录字母、假名与汉字。简繁中文、英语、葡萄牙语、西班牙语和俄语的文案字母和汉字也由各自首选 MiSans 覆盖。蒙纳确认日、韩专用字体存在，尚未查到小米向第三方提供的许可下载。韩文目录的 354 个不同谚文字符由系统字形显示。
- 验证：macOS 26.5.1 arm64、Node 24.22.3。ESLint、TS strict、Vitest（20 文件、136 项）、Web Runtime 和 Studio 构建、macOS arm64 Tauri release 编译、Cargo fmt、锁定离线 Clippy 与工作区 Cargo tests（24 项）退出 0。WebKit 的 Studio 完整工作流及八语言验证 2 项通过，本机 Chrome 的八语言验证 1 项通过。测试检查本地 WOFF2 / PDF、离线来源约束、旧偏好迁移和日语首选字体。仓库 Chromium headless shell 缺少可用的 ICU 数据，改用本机 Chrome 验证。
- 体积：字体 0 → 14,962,464 B，含版权和协议共 15,042,394 B。六份 WOFF2 均与锁定 SHA-256 一致。已在 Tauri release 二进制确认六份字体、版权声明和协议的嵌入路径。Studio 静态导出模板无字体文件。
- 人工验收：母语编辑审校、Windows 桌面实测及负责人听测待验。M0 签字和云端门禁维持原记录。
- 回滚方式：撤回本条记录关联的 Studio 界面、字体锁、构建与定向测试改动。字体缓存可独立清理。

## 2026-12-04 | v0.1.0 | Public release preparation

- Scope: Public MIT source and Windows x64 / macOS Apple silicon Studio packages. The release does not sign off on the open device, audio, and export gates.
- English README, release notes, and three screenshots captured from the actual Studio with the bundled CC0 project. The public snapshot excludes the archived design materials. GitHub Issues and Discussions are enabled.
- Windows pipeline: MSYS2 UCRT64 builds the pinned Xiph encoder and decoder from source, and Tauri 2.13.0 packages the Windows x64 NSIS installer. macOS uses the existing ad-hoc-signing package script. GitHub release publication requires both build artifacts from the same revision.
- Local results: lint, typecheck, 136 conformance tests, SDK build, Rust format, fresh three-source Opus compiler validation, and macOS packaging passed. The macOS ZIP contains the executable, offline Studio export template, encoder/decoder, and license notices. Windows runner and installation verification are pending.

## 2026-12-04 | v0.1.0 | Public GitHub release

- Publication. MIT source was pushed directly to `main`. The annotated `v0.1.0` tag points to `8c1d6dd7b4168ea0212b2a03e6f5e155b405eda9`. The public repository has Issues and Discussions enabled and links to the latest release. [Public source](https://github.com/Huckrick/Audivren) · [Release](https://github.com/Huckrick/Audivren/releases/tag/v0.1.0)
- Build verification. The locked Rust and pnpm inputs built on Windows x64 and macOS arm64. Each runner encoded Opus, decoded it with the reference decoder, and checked repeat builds. Windows media staging now flushes a writable file handle before atomic publication. Compiler and media Rust tests passed locally with 13 tests. [Release workflow](https://github.com/Huckrick/Audivren/actions/runs/47325097518)
- Distribution checks. Downloads from the public release matched `SHA256SUMS.txt`. The Windows NSIS installer is 20,527,922 bytes. The macOS application ZIP is 23,930,105 bytes and its arm64 app passed `codesign --verify --deep --strict` with the ad-hoc signature. [Checksums](https://github.com/Huckrick/Audivren/releases/download/v0.1.0/SHA256SUMS.txt)
- Open verification. Physical Windows installation, owner listening and long-duration checks, and Godot exports remain pending. The separate Linux engineering CI encountered missing offline Rust dependencies and native build prerequisites, an unbuilt Studio test executable, a music fixture encoding timeout, and a cross-platform license inventory mismatch. M0 remains pending and the Cloudflare gate remains deferred. [Linux engineering CI](https://github.com/Huckrick/Audivren/actions/runs/47325096125)

## 2026-12-04 | WP03B and WP06 maintenance | Restore the Linux CI checks

- Scope. The GitHub branding commit exposed an existing failure in the Linux engineering checks for T14, T18, T19 and Studio browser verification. The release workflow and public v0.1.0 assets were independently checked. [Failing CI run](https://github.com/Huckrick/Audivren/actions/runs/47327743757)
- Changes. Fetch locked Cargo dependencies before offline tests and install the Tauri build prerequisites on Ubuntu. Build the Studio test server before Playwright. Generate the original music fixtures with an optimized Rust binary and report encoder launch errors. Preserve license notices for other platforms. Use artifact-compatible log names.
- Local evidence. Targeted ESLint, TypeScript test configuration, and 136 conformance tests passed on macOS arm64. A clean fixture build generated all eight original assets in 236.52 seconds. Each 299.52-second track took 70.2–71.8 seconds, and all eight output hashes matched the previous reference. The public README and release page contain the rendered Studio logo. The configured share image returns HTTP 200.
- First Linux rerun. All 136 conformance tests and 26 browser checks passed. Static site generation and artifact upload passed. An incomplete or differing response for the official MiSans ZIP blocked the Studio build and caused the remaining browser and Tauri compile failures. [First Linux rerun](https://github.com/Huckrick/Audivren/actions/runs/47329756240)
- Font download recovery. Retry the official Xiaomi archive with revalidation of the expected response status, byte count and SHA-256. Local cold-cache preparation downloaded three official ZIPs and verified all six WOFF2 assets. An injected short response and invalid checksum recovered on retry, and three bad responses failed. Both WebKit Studio tests and all 28 Chrome browser tests passed from the clean build.
- Final CI verification. Commit `68599f7` passed the full Linux engineering run with 136 conformance, 28 Chromium and 24 Rust tests. The static site check passed with 275 files and zero repository hygiene failures. The engineering reports were uploaded successfully. [Linux engineering rerun](https://github.com/Huckrick/Audivren/actions/runs/47331687283) · [CI reports](https://github.com/Huckrick/Audivren/actions/runs/47331687283/artifacts/15838454916)
- Owner checks. Physical-device and listening gates remain pending. No runtime dependency, audio format, sample, or quality gate changed.

## 2026-12-05 | AAPI v1 | Studio automation and SoundBot delivery

- Scope and acceptance. AAPI is an independently authorized Studio work package covering T12, T13, T14 and T15. [ADR 0014](docs/adr/0014-aapi-local-authoring.md) and the [public AAPI contract](docs/public/AAPI.md) record the application boundary and method schemas.
- Studio. Added opt-in local HTTP JSON-RPC, scoped grants, discovery and object queries, atomic undoable batches, explicit save, build jobs and change polling. Superseded saves are rejected before publishing a refreshed build pointer. The Settings panel ships in all eight Studio languages.
- SoundBot. Added the Audivren host to the middleware workspace. The existing timeline mixer renders WAV for new WorkUnit delivery and hash-checked replacement. Replacement preserves the UUID and previous file. The active source enters the normal rights-review flow when its content changes.
- Verification on macOS arm64. Lint, strict TypeScript, 136 conformance tests, runtime build, Rust format, locked Clippy and 24 workspace Rust tests exited 0. The 29-test browser suite passed in desktop Chrome with an alternate loopback port. The AAPI editing and media workflow also passed in Playwright WebKit. The SoundBot Python client and real mixer rendered and delivered two WAVs over HTTP, kept the Asset UUID across replacement, and restored the former hash via Studio Undo.
- Distribution. The native macOS arm64 preview ZIP built and passed strict ad-hoc signature verification. The ZIP is 24,799,511 bytes versus 23,930,105 bytes for the prior public arm64 archive, measured across the two build environments. Web Runtime import boundaries passed.
- Remaining gates. The macOS native UI verification could not complete through the desktop test controller. A packaged SoundBot and Studio joint UI test, Windows x64 installation and native two-app verification, and owner listening are pending. Validation of the real SoundBot Python rendering path used the Studio development editor host. AAPI is scoped to desktop authoring. The isolated implementation commits can be reverted independently in each repository.

## 2026-12-05 | AAPI v1 | Default startup and SoundBot pairing

- Scope and acceptance. T12–T15. Desktop Studio starts AAPI by default, persists the switch and preferred port, and rotates the project-scoped session when the port preference changes. The IPv4 loopback listener tries 53871, 53873 and 53879 before asking the OS for an available port. Studio shows the bound URL.
- Protocol and UI. The handshake adds a credential-free service marker and a one-use SoundBot code valid for two minutes and at most five incorrect attempts. The code routes to the actual Studio port. Studio chooses the grant scope. Script tokens remain available. Studio and SoundBot include translations for their respective eight and six interface languages. [ADR 0014](docs/adr/0014-aapi-local-authoring.md) and the [AAPI guide](docs/public/AAPI.md) describe the exchange.
- Dependencies and package size. Production dependency versions and license notices are the same. The ad-hoc-signed macOS arm64 Studio ZIP grew from 24,799,511 to 24,829,292 bytes. SoundBot's frozen macOS arm64 backend passed its PyAV and FFmpeg bundle checks. The original MiSans font hashes and Xiaomi license matched the SoundBot packaging manifest.
- Verification on macOS arm64. Lint, TypeScript, 136 conformance tests, build, size, Rust format, Clippy, 24 Rust tests and 29 Chrome browser tests exited 0. The size report still shows the original Web release targets as exceeded. The AAPI test covered default startup, exact loopback Host and browser-origin rejection, read-only pairing, one-use redemption, five-attempt invalidation, revocation, and port and preference persistence. An independent SoundBot probe occupied all presets, paired on the OS-assigned port and rendered two WAVs. Replacement preserved the asset UUID and Studio Undo restored the original source hash.
- Desktop verification. Both arm64 preview app signatures passed strict verification and both applications started on macOS. Studio's discovery endpoint responded on 53871, and the frozen SoundBot backend returned HTTP 200 to its health check. SoundBot's localization, renderer contract and sandboxed Electron preload checks passed. A direct application launch with an isolated SoundBot profile succeeded after the initial LaunchServices attempt did not initialize its backend.
- Pending and rollback. Interactive native two-app delivery and owner listening are pending. Windows x64 verification was not run for this preview. The pairing changes can be reverted separately in each repository. AAPI can be disabled from Studio settings.

## 2026-12-05 | AAPI v1 | Automatic desktop registration

- Scope and acceptance. T12–T15. The owner replaced pairing codes with automatic registration for SoundBot and local agents. Studio publishes a session credential in the current user's local application data and removes its entry when the AAPI session stops. The listener still uses loopback and checks both the registration credential and session. The AAPI settings list requesting tools, their granted scope and revoked entries. The user can limit automatic grants to reads or disable AAPI.
- Contracts and localization. Added POST /aapi/v1/connect, converted the CLI and Python example to local discovery, and kept explicitly issued project tokens. Browser Origin and Host checks remain in force. Studio and SoundBot retain eight and six localized interfaces respectively. [ADR 0014](docs/adr/0014-aapi-local-authoring.md) and [AAPI guide](docs/public/AAPI.md).
- Dependencies and package size. Production dependency versions and notices are unchanged. The signed Studio arm64 archive measured 24,829,292 bytes before and 24,842,529 bytes after. The signed SoundBot bundle includes a fresh backend that passed its PyAV and FFmpeg checks. The runtime import and temporary size gates passed. The original Web release size targets remain exceeded.
- Automated checks on macOS arm64. Lint, TypeScript, 136 conformance tests, 29 browser tests, build, size, Rust format, locked Clippy and 24 Rust tests exited 0. The browser test checked private file permissions, unauthorized registration, read-only scope, idempotent requests, revocation, and session cleanup. SoundBot localization and renderer contract checks passed.
- Desktop checks. With all preset ports occupied, packaged SoundBot opened the source fixture project on the OS-assigned port without interaction beyond choosing the host. The local Agent CLI and Python example connected and applied their Event and Bank edits. The real SoundBot mixer delivered and replaced WAV material, and Studio Undo restored the original hash. The two signed macOS preview applications were opened. The native Studio accepted CLI registration and the frozen SoundBot backend returned HTTP 200.
- Remaining gates and rollback. Windows native verification and owner listening are pending. Revert the two independent repository commits to restore the previous pairing flow.

## 2026-12-05 | AAPI v1 | Load existing sources in the SoundBot timeline

- Scope and acceptance. T12, T13 and T15. Selecting an existing Audivren Asset now loads its actual source and waveform as the original-source clip in SoundBot. The Add Asset entry starts an empty track. The source clip uses the existing audition and mixer. After a replacement, SoundBot reloads the changed audio.
- Contract. The read endpoint accepts an Asset UUID and its expected source hash, resolves the current Studio draft, verifies the source bytes and rejects unauthorized or stale requests. SoundBot keeps the selected source in a temporary folder. [ADR 0014](docs/adr/0014-aapi-local-authoring.md) · [AAPI guide](docs/public/AAPI.md)
- Verification on macOS arm64. Lint, TypeScript, 136 conformance tests, 29 browser tests, build, size, Rust format, Clippy and 24 Rust tests exited 0. The browser test checked exact WAV bytes before save, read-only access, invalid and stale requests, replacement and undo. The packaged SoundBot test selected a real Studio WAV, drew nonzero peaks, scheduled non-silent samples, delivered a gain-edited replacement and verified that Studio Undo restored the original source hash. Add Asset started an empty timeline.
- Packaging and limits. Both preview signatures passed strict verification. The Studio arm64 archive grew from 24,842,529 to 24,857,047 bytes. The SoundBot frozen backend and its localization and renderer checks passed. Production dependencies and licenses were unchanged. Physical Windows verification and owner listening remain pending.
- Rollback. Revert the two independent repository commits to remove source reading and restore the former behavior.

## 2026-12-05 | Desktop releases | Audivren v0.2.0 and SoundBot v1.1.0

- Scope and acceptance. T12, T13 and T15. The owner approved both public releases. Both main READMEs describe automatic AAPI connections, authoring and source WAV round trips. SoundBot's main README is in English.
- Audivren. Source tag v0.2.0 points to `48dd137`. Windows x64 and macOS Apple silicon builds passed the locked native compiler and package checks. The two published asset digests matched SHA256SUMS.txt. The downloaded macOS ZIP also passed strict signature verification and reports version 0.2.0. [Release](https://github.com/Huckrick/Audivren/releases/tag/v0.2.0) · [Desktop build](https://github.com/Huckrick/Audivren/actions/runs/47534521316)
- SoundBot. Source tag v1.1.0 points to `50ed4ce`. The build-only tar and cross-spawn pins were updated. Local version checks, 109 tests, frontend checks and the installed macOS smoke passed. The initial CI smoke expected the previous middleware menu. Workflow revision `1b9e1bf` checked the Audivren option and isolated offline assistant testing, then rebuilt the tagged source. Both runners passed installed-app checks. The two release asset digests matched SHA256SUMS.txt before publication. [Release](https://github.com/Huckrick/SoundBot/releases/tag/v1.1.0) · [Desktop build](https://github.com/Huckrick/SoundBot/actions/runs/47536033603)
- Package sizes. Audivren Mac ZIP 24,347,819 B and Windows EXE 20,814,133 B. SoundBot Mac DMG 221,437,300 B and Windows EXE 211,081,875 B. The local v1.1.0 SoundBot and v0.2.0 Studio host also passed the WAV load, playback, replacement and Undo probe.
- Remaining gates. Owner listening, physical-device follow-ups, and long-duration checks retain their existing status. The previous releases remain available from both repositories.

## 2026-12-06 | WP06 / AAPI | Independent Bank authoring, spatial audition and quit protection

- Scope and acceptance. T05, T12, T13 and T15. WAV/FLAC import creates the Asset and linked single Sound. Events and empty SoundBanks are created independently. Membership changes come from explicit selections or drops. Deleting an Event removes its Bank entries and WorkUnit placement in one Undo transaction, while preserving the Sound, Asset and other Bank members.
- AAPI and SoundBot. An explicit SoundBot delivery still creates its playable Event. With no SoundBanks in the project, the delivery leaves the Event unassigned. SoundBot's local renderer no longer preselects a sole Bank. No AAPI method or document schema was added. [AAPI guide](docs/public/AAPI.md)
- Spatial and desktop. Mixer source audition uses a fixed-radius HRTF point source. The game scene uses an Event, listener and emitter pose, the Core distance curve and existing RTPCs. Both previews reset independently. Closing the desktop window or using Studio's macOS Quit menu reaches the same save dialog. Discard deletes only the active draft's checked autosave. The eight Studio locales cover the changed controls. [Spatial guide](docs/public/SPATIAL_M0.md)
- Automated verification on macOS arm64. Lint, strict TypeScript, 136 conformance tests, 31 real Chrome tests, production build, size, Rust format, locked Clippy and 25 Rust workspace tests exited 0. The exit dialog regression exercised cancel, failed save, save before exit and explicit discard. SoundBot's renderer and six-language checks exited 0.
- Native verification. In an isolated Cocoa/WKWebView test app, a real WAV delivery to an empty project created no SoundBank. The window minimized and restored. Closing, canceling and closing again supported saving or discarding, verified against the project file and autosave on disk. A direct OS process termination bypasses the in-app prompt. The ad-hoc signature passed after ZIP extraction. AppKit read the branded icon from the bundle and all ten icon representations decoded. Visual verification of the minimized Dock tile and a physical Command-Q check remain pending.
- Package and dependencies. No dependency or license changes. The local arm64 ZIP is 24,972,021 B versus 24,347,819 B for the public v0.2.0 ZIP. Standard is 20,451 B gzip and Standard with spatial and adapter is 23,705 B gzip. The original publication budgets remain exceeded. The GitHub release and tags were untouched.
- Remaining gates and rollback. Windows native testing and owner listening remain pending. Revert the local maintenance commit for Studio and restore the SoundBot renderer's previous single-Bank selection behavior if rolling back. No follow-on work package was started.

## 2026-12-06 | WP06 | Finder small application icon

- Scope and acceptance. T12 and T15. The owner reproduced corrupted colors in a freshly extracted app's Finder list icon. On macOS 26.5.1, AppKit rendered the reported archive as a colored block at 16 and 32 px at 1×. The 64 px image already rendered normally.
- Fix. The generator writes separate RGB and alpha entries for the two small 1× representations. The packager rejects conflicting or missing entries and validates the full set with `iconutil`. The artwork and app identifier are the same. [Finder icon compatibility notes](https://chromium.googlesource.com/chromium/src/+/HEAD/docs/mac/icons.md)
- Verification. Regenerated identical icon bytes twice. The packaging guard rejected the previous icon and accepted the new one. The rebuilt and freshly extracted Apple silicon app passed strict signature verification. AppKit's 16 and 32 px 1× images showed the triangle and contained zero brightly saturated pixels, down from 130 and 365 in the previous renders. The 64 px image matched pixel for pixel. Lint and 136 conformance tests exited 0.
- Package and rollback. No dependency or license changes. The local ZIP is 24,875,116 B versus 24,972,021 B for the preceding test ZIP. The change is isolated to packaging, build tooling and the macOS icon. Revert the Finder-icon follow-up commit to restore the prior asset and packaging behavior.

## 2026-12-06 | WP06 | Planar game-object monitoring, spatial audition and mixer meters

- Scope and acceptance. T05, T09, T11, T12 and T13. Game Objects renders the registered listener and emitters in a planar X/Z or Y/Z view. The viewer includes emitter selection, a distance outline, scale and an optional listener-follow view. It waits for an accepted listener transform before drawing the listener. The shipped three.js preview publishes actual accepted poses through the existing same-origin telemetry and can download a snapshot for Studio desktop or cross-origin inspection. Game Objects is read-only.
- Authoring. Event Audition uses a separate planar workspace and requires explicit listener placement. The emitter, listener and range handles support live movement. The Core computes the sphere or upper/lower hemisphere result and the distance curve. RTPCs switch in the same workspace, with separate display and authored input ranges. Range edits interpolate the previous curve at the new boundaries. Studio preview geometry stays in the session. [Spatial workflows and Wwise references](docs/public/SPATIAL_M0.md)
- Mixer and exit. Studio Buffer previews feed real post-fader stereo taps and a common monitoring output. RMS, peak hold and sampled 0 dBFS indication use Web Audio samples. Faders group a pointer gesture into one Edit, and the direction pad controls the fixed-distance source audition. The quit dialog uses an opaque Studio surface and a darker backdrop.
- Verification on macOS arm64. Lint, strict TypeScript, 139 conformance tests, production build, size, 32 Chrome tests and three targeted WebKit tests exited 0. The browser scene test drove the exported game's listener to X=4.2 m, observed its registered coordinates in Studio, checked stale-object removal and reopened the downloaded snapshot. Other tests exercised coverage-dependent audio, RTPC range changes, fader drag/undo, mute, meters and quit opacity. Control screenshots are in ignored `reports/local`.
- Package. No added dependency or license changes. The local Apple silicon ZIP is 24,760,468 B and passed strict ad-hoc signature verification after extraction. Standard remains 20,451 B gzip and spatial Standard with adapter remains 23,705 B gzip. No change to AAPI, the project schema or the audio Runtime protocol.
- Remaining gates and rollback. Cross-origin live streaming into desktop Studio, Windows native testing and owner listening were not verified. Direct Media audition remains on its existing player path. Revert this Studio follow-up commit to restore the previous authoring and preview screens.

## 2026-12-06 | WP06 / AAPI | Audivren Studio v0.2.1

- Scope and acceptance. T12, T13 and T15. Package the independent Event and SoundBank workflow, Finder icon repair, quit protection, and the owner’s spatial and mixer refinements. Update the English README, spatial guide, starter-project screenshots and release notes.
- Studio behavior. Game Objects and Profiler share planar, 3D and split views of reported positions. Event Audition keeps its manually placed listener and separate preview controls. The mixer displays post-fader RMS and peak during Buffer audition.
- Contract and dependencies. The desktop bundle reuses the existing three.js dependency. The spatial snapshot, AAPI and runtime build formats stay compatible. No production dependency or license change.
- Verification on macOS arm64. `pnpm lint`, `pnpm typecheck`, `pnpm test` (139 tests), `pnpm build:studio`, Rust format, locked Clippy, and locked Rust tests (25 tests) exited 0. Four focused Chrome tests passed with real Studio playback, exported three.js telemetry, Bank and Event edits, and the save-on-exit workflow. Locked Cargo metadata resolves the six Rust workspace packages to 0.2.1.
- Remaining gates. Owner listening, physical Windows verification, and M0 sign-off remain pending. Live Web telemetry requires a shared origin. Desktop Studio imports exported snapshots.
- Rollback. The v0.2.0 desktop packages and source tag remain available. No project format migration is required.

## 2026-12-07 | WP05–WP06 / AAPI | Audivren Studio v0.2.2

- Scope and acceptance. T02, T03, T05, T08, T12, T13 and T15. Review and package the owner's Audio workbench, Game Syncs and State Matrix, per-Asset spatial routing, channel conversion, Event Audition and Runtime changes. Refresh the English download information, notes and screenshots.
- Contract. Optional Asset `spatial` flag in schema v1, with a 2D authoring default and legacy compiled emitter routing when the flag is absent. A matching Web SDK applies explicit 2D/3D values. [ADR 0015](docs/adr/0015-asset-spatial-routing.md)
- Review fixes. Recheck the project and original source before applying a completed conversion. Compute and store peaks under the same project root. A regression test covers a concurrent source replacement. Apply Rust formatting.
- Verification on macOS arm64. Lint, strict TypeScript, generated contracts, build, size, Rust format, locked Clippy and locked Rust tests exited 0. Passed 145 conformance, 28 Rust, 32 Chrome and 4 WebKit tests. The existing Godot headless PCM smoke passed all 17 assertions.
- Dependencies and size. No dependency or license changes. Standard gzip 20,451 → 20,479 B. Standard with spatial and three.js adapter 23,705 → 23,724 B. The temporary engineering limits pass. The original release targets remain exceeded by 4,095 B and 2,220 B, respectively.
- Remaining gates and rollback. Physical Windows and owner listening checks remain pending. Native Godot retains emitter-based routing. Previous source and packages remain available under v0.2.1. Keep the SDK with its matching build when rolling back.
