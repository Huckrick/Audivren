# M0 Buffer API（WP01）

开发验证接口，不是完整 Bank/Event SDK。`createBufferRuntime({baseUrl, context?, output?, assets?, scheduler?, maxVoices?})` 返回单 Buffer runtime；默认 Bus：1 Master、2 SFX、3 Music、4 UI，ID 保留。其余数据 ID 仍遵循统一 uint32 命名空间。

在真实用户点击/按键回调中立即调用 `unlock()`，然后再 await 网络准备；原生 `resume()` 必须处于该手势链。`prepareBuffer({id,url,mime,maxBytes}, token?)` 显式读取和真实解码。URL 是限定素材根下的相对路径；压缩输入有界，WP01 尚无全局 PCM 预算，后续 WP03A 加入。不要用此路径准备长音乐。

`defineEvent({id,assetId,busId,gainDb,rate,priority,maxInstances,cooldownMs,loop?})` 注册单 Buffer；`postEvent(id)` 同步返回 `Result<EventHandle>`，不隐式读取或解码。未 ready 返回 ASSET_NOT_READY；未解锁返回 AUDIO_LOCKED。Loop 为 [startSec,endSec)，必须在实际解码时长内。

Handle 提供 `id`、`state()`、`stop(fadeMs=20)`。停止幂等，Stopping 保留物理追踪直到 native ended；终态不可复活。未提供尚未实现的 pause/resume、动作列表或 Bank API。

`setBusVolume(id,db,rampMs=20)` 与 `setUserVolume(db,rampMs=20)` 采用线性振幅淡变，输入为 dB。`inspect()` 返回可观测资源台账；PCM = frames × channels × 4，不能代表总 RSS/浏览器音频开销。

`dispose()` 幂等，停止声音、取消逻辑准备、释放所有自有节点、退订回调。自建 AudioContext 关闭；外部 Context 不关闭，宿主须自行管理。原生 decode 不可中断，取消先完成逻辑结果，任务完成后丢弃迟到资源，期间同 ID 不开新解码。

WP01 同 ID 准备合并属于最小路径，调用方取消会取消该合并任务；独立订阅者/Bank 所有权在 WP03A 建立。Core/Backend 的错误边界、状态通知和数据单位仍遵循 CONTRACTS.md。

浏览器自动测试的 OfflineAudioContext PCM、live Analyser 信号和节点清理不能替代人工音质、真实声卡和移动设备听测。
