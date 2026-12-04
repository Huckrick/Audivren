# Rust Compiler 与 Bank/资源事务（WP04）

`pnpm compiler:verify` 从三条原始Kenney CC0录音创建测试工程，调用真实Rust CLI/固定Opus工具，校验Hash、稳定registry、重复构建与缓存。`pnpm compiler:verify --fresh` 清理的仅是专属 `.tools/compiler-project` 编码缓存，用于验证首次编码；不会删除旧构建或源素材。

```sh
pnpm rust run --locked -p audivren-compiler -- <工程目录> project.json [options.json]
```

CLI仅接受受限工程目录和其相对文件，输入JSON≤1MiB。默认options为 outputDir=.audivren/builds、codec=opus、bitrateKbps=256、maxFiles=20000、maxFileBytes=26214400。PCM可以明确选择；敏感Loop采用已声明的PCM例外。读取源WAV/FLAC并核对Hash、帧/声道/采样率，拒绝路径穿越/符号链接、未复核或禁止分发的licenseRef、源变化、非法IR与超限；不自动降质量。

Schema增加可选 `AuthoringProject.licenses`：`{id,name,rights:redistributable|unreviewed|prohibited,source}`。构建时每个实际可达Asset必须找到redistributable记录。此状态由素材来源/负责人确认，工具不能推断法律权利；没有给旧fixture伪造授权。未使用的母版不读取或输出。

Compiler同步统一uint32 registry：现有UUID保留ID，删除实体保留tombstone，恢复同一UUID使用自己的旧ID，新UUID按稳定顺序从nextId分配，0保留、耗尽明确失败。CLI构建在OS文件锁中原子保存更新后的工程registry，取消/失败不回收已分配ID；库调用返回更新后的project，由宿主纳入工程命令/保存流程。锁由标准库File::try_lock提供，进程退出后释放，不依赖会残留的锁目录。

每个Bank从entryEvents遍历所有容器分支并合入dynamicKeep；独立输出Bank JSON。依赖Bank通过引用加载，所有Bank都存在于固定buildId。RuntimeManifest仅保留可达Asset/Sound/Event，保留参数与真实Bus树；UUID引用映射数字ID，私有母版路径/未定义编辑器字段不复制到产物。asset trimDb作为独立可选字段输出，非零时声明asset-trim必要feature，旧执行器不得静默忽略。

媒体缓存键包含源Hash、codec/码率、Loop、固定工具receipt与媒体管线指纹；仅改事件不重编码。共享同内容产物只复制一次。缓存命中仍核对目标Hash/实际字节和源metadata，损坏则重建。Rust serde_json启用现有float_roundtrip功能，确保QC浮点数经磁盘缓存后仍可字节复现；真实录音回归用例曾明确复现旧默认解析导致build-report.json不一致，修复后通过。没有放宽不可变版本校验。

输出包括 manifest.json、banks、哈希媒体、sdk/events.js/ts/d.ts、build-report、credit/第三方声明、_headers/404。品牌文字读取集中brand配置。报告不嵌入本机路径或时间戳；运行时缓存命中计数只在宿主结果，避免影响可复现文件。buildId包含规范化工程、选项、实际产物、编译器/工作区/锁依赖与宿主静态文件指纹。

完整staging经Schema/引用/版本及实际文件数/大小校验后，重命名为不可变buildId目录，再原子替换current.json指针；旧版本保留。重复版本检查完整文件集及Hash，新增/缺失文件也拒绝。取消在媒体/发布边界检查，固定原生编码子进程可由AtomicBool取消并kill/wait。失败/取消不切换指针。崩溃时可能留下未引用版本/临时缓存，旧current仍保留；无自动清除源或旧版本的破坏性清理。

库的CompilerHost显式注入projectRoot、受信toolchainRoot、取消标记、进度和受信静态文件。工具不从导入工程执行脚本、不联网、不暴露shell。当前CLI默认产生scope=audio-only；应用传入完整index/JS等静态文件时才记录complete-site，并把它们全部计入限额。WP06的实际完整网页导出还须逐项验证，当前不拿音频子目录代签整站。

Core BankManager通过小型BankEventEngine接口调用事件引擎，复用同一共享/取消/回滚事务；M0Banks只保留兼容适配。prepareEvent可以持有所有可能分支的准备租约，早完成的资源不会在慢兄弟完成前因TTL被回收；整体完成后统一TTL，失败/卸载/取消逆序释放。ResourceManager允许统一命名空间的任意正ID，不再把M0默认Bus1–4视为全局保留ID；0仍拒绝。资源预留、LRU、物理Voice结束后减持、未完成原生decode继续记账等规则维持。

这份数据/事务层不导出未实现的完整事件播放器；Random/Sequence/Layer等执行语义由WP05实现，Studio在WP06接入。人工品质、真机、长时与云端均保持独立待验。
