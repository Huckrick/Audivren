# Standard Runtime（WP05）

`@audivren/runtime-web/standard` 的 `createAudioRuntime({manifest,banks,baseUrl})` 返回 `Result<AudioRuntime>`。先在用户手势内 `unlock()`，显式 `loadBank(id或name)`；on-demand/Media 先 `prepareEvent(name)`，持有返回租约，随后点击触发 `postEvent(name,{emitterId,rtpc,switches})`。post 不请求网络。准备租约释放不终止已播放实例；卸载 Bank 根据策略等待实例物理结束。所有实例 ID 共用一个非零 uint32 空间。

`StandardEventHandle` 提供 state/error/stop/pause/resume/setRTPC/setSwitch。Preparing 表示原生异步操作未完成；不能当作已出声。暂停 Buffer 会保存位置、停止旧节点，恢复创建新节点；迟到 ended 不影响新节点。dispose 幂等并等待资源拥有权退出，外部 AudioContext 由调用者关闭。

Random 加权/noRepeat、Sequence、Layer、Switch/State、RTPC gain/pitch/filter 均由 Core 执行；规则见 ADR 0009。参数按 instance/emitter/global/default 覆盖，约 30Hz 求值。增益在各级按 dB 相加，Bus 和 UserGain 各应用一次。最终 rate 限 1/16–16；动态 Pitch+Loop、同一 Voice 多 Filter、Media 容器及 Media Pitch/Filter 显式拒绝。

空间入口为 `standard-spatial`；可选音乐为 `standard-media`；两者组合为 `standard-spatial-media`。Media 使用 HTMLMediaElement，单曲槽位独立准备，不全曲解码 AudioBuffer；组合默认 32 逻辑声部中为音乐保留 1 个，Buffer 可用 31 个，物理尾音另设有界额度。普通循环不承诺 gapless/精密 seek。原生 duration 与声明长度分开观察。

实际 Native PCM/Layer 增益、低通、暂停恢复及 Media Bank 清理用浏览器测试验证。自动化与虚拟时钟不代替负责人音质、真机和长时验收。当前原 Standard 16KiB 发布目标尚未达到；本轮到 WP06 使用已批准 20KiB 临时预算，具体值见 reports/size-current.json。
