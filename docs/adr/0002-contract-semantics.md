# ADR 0002 数据标识与异步边界

状态：已接受；依据用户批准的 WP00 契约冻结计划与 V3.1 §05–06。

单项目统一 uint32 ID 命名空间，0 保留；作者实体用 UUID，registry 保留已删除 UUID 的 ID，分配器在 WP04 实现且不得回收。schemaVersion=1，开发协议 runtimeRange >=0.1.0 <0.2.0。字段不嵌入品牌、授权签名或母版绝对路径。兼容扩展字段允许忽略，未知 requiredFeatures 和构建版本组合必须拒绝。

音频时间为单调音频时钟秒；delay/fade/smoothing 为毫秒；Loop 为源采样率整数 [startFrame,endFrame)；空间单位米。所有数据限额及语义验证由作者工具执行；Core 后续保留轻量边界验证，不引入 AJV。

后端通知通过 Scheduler 队列进入 Core，任何回调不能同步重入。物理 Voice ID 在整个会话内不复用。重复 ended 去重，dispose 清除待处理通知。异步 decode/资源准备必须携带 Core generation：每资产在途任务合并，旧代际完成后丢弃并释放；底层不可取消的任务在真实完成前继续计入预留。WP00 只提供通知/生命周期基础与失败可控的测试替身，资源管理器在 WP03A/WP04 实现。

Promise API 用 Result 表达预期失败；宿主违约的 throw/rejection 在 Core 边界映射 BACKEND_FAILED。AssetProvider.read 失败拒绝带 AudioError 的异常，由调用边界转 Result。已取消令牌订阅立即通知；注销和重复 cancel 幂等。取消不等于原生解码停止。
