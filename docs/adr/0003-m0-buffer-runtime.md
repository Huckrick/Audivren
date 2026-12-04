# ADR 0003 WP01 最小真实 Buffer 路径

状态：接受，依据负责人明确授权推进至 WP03B；当前只实施 WP01。

WP01 交付 portable BufferEngine、真实 Web Audio Backend、Web Scheduler/FetchProvider、最小 ESM facade 和 HTML 测试台。使用平台 Web Audio，不增加生产运行库。编解码/空间/Bank/Studio 不在此包提前实现。声音测试素材由 Python 标准库 wave 生成并提交，附生成程序与来源；测试信号不是生产 DSP/编码器。

Backend 契约把空间和滤波控制改为可选能力扩展（spatialControl/filterControl），避免在不支持的 Backend 上出现返回成功的空方法；WP02 增加真实空间实现。基线尚未公开发布，类型变更同步测试与文档。rate、Loop、gain/Bus、结束通知在 WP01 真实实现。已实现接口才导出；Random/Sequence/Layer、pause/resume 在对应工作包前拒绝或不暴露。

物理 Voice ID 由每个 Engine 单调分配且不复用，一个 Backend 只归属一个 Engine；多个 Backend 可显式共享宿主 Context。Backend 只关闭自身创建的 AudioContext。Backend 在原生 ended 时先断开节点，再通过注入 Scheduler 通知；Core 再隔离控制回调。Core 不触发隐式 fetch/decode。

M0 facade 显式 prepareBuffer → defineEvent → postEvent，未建立正式 Compiler/Bank facade。准备任务同 ID 合并，逻辑取消立即生效，原生 decode 结束前不复用 ID；迟到结果释放。WP03A 会在此后端上接正式验证原型的预算/缓存/Bank 事务，而非声称 WP01 已完成资源压力治理。

验收：T01 边界、T02 的基本同时钟启动/停止、T04 的节点/监听清理基础、T08 Micro 真实入口、T11 Chromium 真实节点及离线渲染；听感、Safari/移动真机未测不标支持。初始与结束 RMS、gain/Bus 比例和 fade 用 OfflineAudioContext 检查，真人音质确认仍独立。
