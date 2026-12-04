# M0 资源与 Bank 原型（WP03A）

独立入口 `@audivren/runtime-web/managed`：`createManagedRuntime({manifest,banks,baseUrl,context?,output?,limits?}) → Result<ManagedRuntime>`。构造前校验当前 IR 的小子集：schemaVersion1、范围 `>=0.1.0 <0.2.0`、统一 uint32 ID、单一变体、Buffer/single/单 play、四个默认 Bus、无参数。未知必要 feature、其他动作/容器/Media、外来 build、环、非法 URL/Loop/ID 拒绝。正式 Compiler/完整 Bank 仍是 WP04。

`loadBank(id)` 幂等，同 Bank Loading 返回同一 Promise；resident 在 Ready 前准备并持有 pin，on-demand 仅建立索引。依赖有独立父引用，共享数据按 targetHash+codec/MIME+实际 Context 采样率合并；别名事件映射同一物理解码 ID。

`prepareEvent(eventId,token?,bankId?)` 返回有时限 PreparationHandle。每个调用独立等待/取消/租约；默认30s，主动 release 幂等；调用方或 Bank 取消同样释放租约。仅当仍有等待者才继续共享工作；已进入原生 decode 的取消任务保留预算直到真正结束，不能复用该代际。此期间新 prepare 返回 CANCELLED，调用方可在旧任务结束后明确重试。`postEvent(id,{bankId?,emitterId?})` 同步，未 ready 拒绝，不产生 fetch/decode；成功在开始声音前获取独立 Voice 引用，native ended 才释放。默认 Bank 选择第一个 Ready 且包含事件的 Bank；事件跨 Bank 共享时建议显式 bankId。

`unloadBank(id)` 冻结该 Bank 的触发，取消其准备，停止它拥有的实例；等待实际声音结束再减持。共享依赖/其他 Bank 保持，失败按当前事务取得列表回滚。外部暂停 Context 可能让 native ended 等待恢复；10s 控制时间超时返回 BACKEND_FAILED 并保留 pin，不假装释放。可先恢复 Context 再重试/整体 dispose。

默认预算：steady PCM64MiB、peak managed PCM80MiB、encoded/copies16MiB、idle PCM缓存8MiB、下载4/解码2。`limits` 可显式调整，验证台用 idleCacheBytes=0 检查回归。下载前预留压缩输入与两个潜在副本、解码前已持有 PCM 估计（重采样后帧数+2帧余量）。先淘汰零 Bank/prepare pin、零 Voice、零 pending 的 LRU，不足返回 BUDGET_EXCEEDED，不降质。

真实 decode 核对时长/采样率/声道/PCM字节，实际值更新账本；错误 metadata 可能先触发浏览器原生分配。`observedDecodeOvershootBytes` 和 `peakManagedPcm` 如实记录此过冲，立即释放并拒绝，不承诺用估计阻止原生内部内存。Hash 默认用 WebCrypto 实测，安全上下文下运行。encodedCache 默认0，输入副本与在途数据单独记账；测试用 Pack 外部压缩缓存另计并从可用预算扣除。

`inspect()` 返回当前 Bank/Engine/Backend/资源数据与峰值。理论 PCM/预留、JS Heap、OS 浏览器进程树 RSS 是不同量；浏览器内部工作区/GC不可完整观测。`trimIdle()` 清空允许淘汰的缓存；`dispose()` 冻结取消 → 停止断开节点 → 等真正的在途任务 → 清空账本。只关闭自建 Context；外部 Context 由宿主关闭。Context 已关闭时不返回缓存准备成功。

验证台 `/m0/stress/` 提供真实空间 Loop、场景切换、10k post/stop 和8/16/32/64阶梯；明确显示生成素材身份。200个唯一目标含12条真实 CC0录音、188条生成信号，原始编码文件完全不同，1PCM/199Opus，源和目标Hash见报告。Loose 默认；Pack只是200个完整文件的临时连续载荷与JSON偏移，没有Range、切片流式或生产协议。

负责人已要求长期测试自行进行：代理停止一小时 soak，不等待或自动重启。`pnpm test:soak 3600` 仅是负责人可选入口，Ctrl+C停止；当前报告 CANCELLED_BY_USER，不作为一小时结果。人工音质、Safari/Android/iOS 真机与M0门禁仍为PENDING。Playwright WebKit是桌面自动化引擎，不等于Safari/iOS。
