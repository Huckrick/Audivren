# ADR 0006：M0 资源预算和 Bank 治理原型

状态：实施中，负责人已授权 WP03A；不代表正式 Compiler/Bank 或 M0 品质批准。无新增第三方运行依赖。

新增独立 managed 入口组装 Core ResourceManager、最小 Bank controller、现有真实 Backend/Host。Micro 保持显式准备的基线，资源治理增量按 Standard 候选单独计量。只接受现有 RuntimeManifest/RuntimeBank 类型中经过明确校验的单 Buffer/single/play 子集；不解释未实现的动作/容器/参数/Media。使用现有 Schema 字段，不另造稳定协议。正式编译与完整事务留给 WP04。

资产按 targetHash+codec/profile+实际 Context 采样率共享一个物理 decode ID；数据 ID 与运行对象句柄分开。别名事件映射到物理资源，不复制 PCM。每个准备调用独立取消和租约；同键工作共享，取消某个等待者不影响其他等待者。全部所有者取消时中止读取，已进入原生解码的任务继续占预留到真正结束，期间不复用该 decode ID/代际。迟到结果不能恢复 Bank Ready。

分别记录 decoded PCM、reserved PCM、inflight encoded、decoder/input copies、encoded cache、bankPins、preparePins、activeVoiceCount、pendingCount、generation、lastUsed 和峰值。下载默认4、解码2；实际读入/解码前先按声明原子预留，超过预算先淘汰零 pin/voice/pending 的 LRU。下载字节与解码后真实元数据必须核对；错误 metadata 可导致浏览器先有内部原生分配，这种过冲必须记录/报错，不能承诺用估计阻止内部内存分配。浏览器 GC/decoder 工作区不在精确台账内。

resident 在 Bank Ready 前解码并持有 Bank pin；on-demand Ready 仅表示索引可用，显式 prepareEvent 返回有时限租约，post 未 ready 拒绝且不产生网络。播放先取得独立 Voice 引用，native ended 才释放。Bank unload 先冻结触发、取消本代准备、停止本 Bank 实例，等物理结束后释放 pin；失败只回滚本事务获取的持有。共享 Bank/依赖和其他场景不受影响。重复同 Bank load 幂等，不增加显式持有次数。

销毁顺序：冻结/逻辑取消 → Engine/Backend 停止并断开自有声音 → 等不可取消任务真正结束 → 清除资源台账和自有字节。不得把 stop/cancel 当物理内存已经释放。

T17 验证：12 条已有真实金样本，加可追溯程序生成的不同内容扩到≥200唯一目标 Hash，记录时长/声道分布；100次场景切换、10k post/stop、1h真实时间 soak、8/16/32/64真实渲染阶梯。Loose 为默认；小型整包 GET 仅测试 PoC，索引+连续字节可拆回独立媒体，不依赖 Range，不加入生产协议。预算/任务回归、网络、主线程分位数、已知 PCM 与观测内存分开报告。

Android/iOS 真机不可用时明确 NOT RUN 并阻断对应平台支持声明；headless/仿真不是实机。人工音质、true peak/带宽及 M0 负责人门禁继续保留。不得为完成 WP03A 擅自开发 Studio 或正式 Compiler。

负责人最新决策：停止代理运行一小时 soak，长期测试由负责人进行；不等待或自动重启。已停止的短时记录标记 CANCELLED_BY_USER，不作为一小时证据。其余短自动检查继续，随后按授权进入 WP03B，M0 长时品质门禁保留 PENDING_OWNER。
