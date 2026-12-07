# WP00 开发契约

状态：0.1 开发基线，尚未作为公开稳定 SDK 发布。canonical Schema 位于 packages/contracts/schema/protocol.schema.json；生成产物不可手工编辑。

## 数据

AuthoringProject 保存 UUID、母版相对路径、来源 Hash、质量和许可引用、工作单元、声音、事件、参数、Bus 和 Bank。RuntimeManifest 保存数字 ID、相对产物 URL、变体、features 和版本；RuntimeBank 保存当前 build 的资产/事件/依赖 ID。WorkUnit 只管组织，Bank 管加载生命周期。dynamicKeep 在此基线引用 Asset UUID。

Asset 的 `spatial` 是 v0.2.2 加入的可选布尔字段。作者工程缺省为 2D，编译器为新产物写入明确的路由值。旧运行时产物省略该字段时，更新后的 Web Runtime 仍按发声体决定空间路由。Media 只支持 2D。[ADR 0015](../adr/0015-asset-spatial-routing.md)

统一 uint32 ID 命名空间（1..4294967295），0 保留；registry 的 deleted 条目不回收，nextId 必须大于历史最大值。稳定 UUID 不因改名变化。跨 build 混装拒绝；未知 schemaVersion/必要 feature 明确拒绝，兼容扩展字段允许忽略。

runtimeRange 使用空格分隔的 semver 比较器交集，例如 `>=0.1.0 <0.2.0`，也可使用单个 semver 比较范围；当前不支持 npm OR/hyphen 等扩展。Compiler/迁移后续扩展时补充 fixture。当前开发 Runtime 版本为 0.1.0，识别 feature 名称不代表相应功能已经实现。

每个 JSON 文档最大 1 MiB、每数组最多 10000 项、容器深度至多 16；组织/Bus/Bank 图另限 256 层。拒绝未知引用、环、重复名称/ID、非法 Loop/权重/参数。路径必须为规范项目相对路径/URL，拒绝绝对、反斜杠、点段、查询、fragment、控制字符与百分号编码；未来编码路径支持需单独验证。运行时不读取母版路径。

## 时间、异步与所有权

音频绝对时间为 Clock 秒；delay/fade/smoothing 为毫秒；源帧为整数 [startFrame,endFrame)；位置单位米。Scheduler 只唤醒控制任务，不推进音频时间，wakeAfter 不得同步回调。取消源重复 cancel/unsubscribe 幂等，已取消订阅立即回调。

Backend 只暴露数值句柄与元数据；每个物理 Voice ID 唯一，结束通知至多一次。CoreSession 防御性地排队、去重，销毁或退订后丢弃迟到通知。CoreSession 当前只有 observeVoice/dispose，不是 Event 引擎。拥有 Backend 时才调用其 dispose；重复 dispose 返回同一 Promise，宿主异常返回 BACKEND_FAILED。

同资产 ID 的 decode 在途任务不可被新代际覆盖；实际资源管理器负责合并任务、预留、取消与迟到释放。逻辑取消不能释放仍在原生解码中的预算。相关 Mock 仅模拟状态和通知，不产生真实 PCM。

宿主预期异步失败返回 Result。AssetProvider.read 按接口拒绝 AudioError，由边界适配；非预期 throw/rejection 用 runHostTask 映射 BACKEND_FAILED。MediaBackend/PreparationHandle 仅为可选类型契约，没有可调用空实现，也没有精密循环保证。

CLI：`pnpm rust run --locked -p audivren-project -- <project|manifest|bank> <file>`，成功输出 JSON ok=true/退出0；校验失败输出有限条错误及相对 JSON 字段路径/退出1；参数错误退出2。文件读取有界，不执行工程脚本，不输出输入文件的本机绝对路径。
