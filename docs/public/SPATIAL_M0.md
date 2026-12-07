# M0 空间入口（WP02）

独立 `@audivren/runtime-web/spatial` 的 `createSpatialRuntime(options)` 继承 Buffer API，增加 `createEmitter(config)`、`setEmitter(id,pose)`、`setListener(pose)`、`removeEmitter(id)`。`postEvent(id,{emitterId})` 选择空间 Voice，省略则仍为 2D，无 Panner。HRTF 默认物理上限 8，超限返回 VOICE_LIMIT，不偷偷切算法。配置只在创建时选择。

config = `{model:'equalpower'|'hrtf',refDistance,maxDistance,rolloff,cone?}`。距离 gain = ref / (ref + rolloff × (clamp(distance,ref,max) − ref))，超过 max 保持末端增益。cone 可选 `{innerDegrees,outerDegrees,outerGainDb}`，按完整夹角从内到外线性插值振幅，单位角度 0..360，缺省全向。Core 唯一计算距离/锥形 gain；Web Panner rolloff=0、cone=360，距离 GainNode 应用结果一次；保留基础 VoiceGain/Bus/UserGain。移动距离增益平滑 20ms。

Pose 为右手米制，`position/forward/up` 三元组。Core 拒绝 NaN、零向量或平行基向量，正交归一化方向。每个 AudioContext 的原生 listener 是全局状态，因此同时只能有一个 Audivren 空间 owner；宿主不要同时使用 three.PositionalAudio 操作同一 Context 的 listener。非空间 Runtime 可共享 Context，所有权规则不变。

Firefox Listener 尚无对应 AudioParam 的路径使用原生 setPosition/setOrientation；仅即时更新，未来时刻请求明确 UNSUPPORTED_FEATURE，不用即时调用冒充未来调度。WebKit 原生 interrupted 状态映射为契约 suspended，仍需真实手势恢复且不得带锁播放。

`createThreeAdapter(audio,{unitsPerMeter:1})` 接受 three Object3D/Camera 的结构接口，读取更新后的 matrixWorld，不导入 three 本体。`bindListener(camera)`；`bindEmitter(object,config)` 返回 `Result<{id,dispose}>`；在宿主 render loop 调用 `update()` 并处理 Result；适配器不自己创建帧循环。世界 -Z 是 forward，+Y 是 up，世界基向量在 Core 归一化，位置除以 unitsPerMeter。父变换包含在内，未变对象不重复提交；每个 binding 重用 Pose/比较缓存。

Emitter 绑定的 dispose 幂等，移除宿主对象引用、停止相关逻辑实例；等待 native ended 才释放 Panner 与资产引用。`unbindListener()` 丢弃相机引用并重置默认姿态。场景退出先 adapter.dispose()，再 runtime.dispose()。2D Micro 没有空间实现；例子自带的 three renderer 体积与 SDK 分开。

验证台：`pnpm dev:m0` → `/m0/three/`。自动化量化左右翻转、监听旋转、2 倍距离 0.5 振幅、8 HRTF 上限、解绑清理及真实 WebGL 场景；不是声卡、HRTF 听感或真实 GPU/移动设备性能认证。

## Studio 试听

- **Mixer → Source Positioning Preview** 选择 Buffer 素材，在方位／仰角图上拖动固定一米的双耳点声源。试听复用关联 Sound 的混音路由，角度按素材保留到会话结束。总线上 L/R 电平表显示 Studio Buffer 试听的推子后 RMS 和保持峰值。监听输出汇总 Studio 音频图，包括编译产物的播放。直接通过 Media 播放器试听的长曲沿用原有音频路径。 [Web Audio AnalyserNode](https://www.w3.org/TR/webaudio/#AnalyserNode)
- **Game Objects** 查看实际游戏提交的 Listener 和 Emitter。俯视为 X/Z，侧视为 Y/Z。可以在平面视图、3D 视窗和同步分屏之间切换，跟随听者、选取发声体并查看它的坐标、距离范围和到听者的距离。Profiler 的 Game Objects 提供同一视图。未收到 Listener 时地图留空。浏览器版 Studio 可通过 **Open game preview** 接收同源预览的实时坐标。不同源或桌面版通过游戏里的 **Download Scene Snapshot** 与 Studio 的 **Import scene snapshot** 读取实测坐标。快照标明静态来源。 [Wwise 对象监听和捕获](https://www.audiokinetic.com/files/?get=2015.1.9_5624%2FWwise_Fundamentals_en.pdf#page=49) · [Wwise 集成中的游戏场景俯视](https://documentation.help/Wwise-Unity-Integration/pg__rooms__portals__tut.html)
- **Event Audition** 选择 Event，点击视图放置试听听者。3D 视窗中拖动发声体或听者可调整 X/Z，按 Shift 拖动可调整 Y 高度。俯视和侧视也能拖动发声体、听者和距离手柄。右侧在距离曲线和 RTPC 之间切换。球形、上半球和下半球的覆盖会改变直接试听的可听方向。参考距离、衰减距离上限和滚降由 Core 计算。超过衰减距离上限时，距离增益保持曲线末端值。
- **素材路由** 可在 Audio 工作台把 Buffer 素材设为 3D。新导入和作者工程中尚未设置该标记的素材默认以 2D 播放。Event Audition 可为所选 Event 关联的 Buffer 素材启用 3D。Media 长曲保持 2D。更新游戏时，重新构建并使用随构建分发的 Web SDK。[路由契约](../adr/0015-asset-spatial-routing.md)
- **场景 RTPC** 可以原地切换参数、查看完整范围或前／后半段、拖动控制点及试听指针。编辑输入最小值或最大值会在新边界插值，范围内保留原控制点。现有 Event／Sound 绑定实时响应参数。 [Wwise RTPC 与距离参数示例](https://www.audiokinetic.com/download/documents/WwiseProjectAdventure_en.pdf#page=102)
- 游戏通过 `createEmitter` 设置距离和可选锥形参数，通过 `setEmitter`、`setListener` 更新世界坐标。上述场景位置和覆盖是 Studio 试听状态。编译产物试听会在下一次触发时采用新的滚降与覆盖范围。RTPC 和 Bus 编辑沿用工程契约。

Web 宿主可将 `createSpatialTracker(runtime, source, session).control` 交给 three adapter，并将 `tracker.capture()` 附在现有的 `emitMetrics` 数据里。追踪器记录声引擎接受的游戏姿态，发声体在注册并收到坐标后才出现。移除对象、释放引擎或停止接收数据后，视图会移除过期对象。浏览器捕获沿用同源 BroadcastChannel。Studio 桌面监听视图没有跨进程发现任意游戏引擎的能力。
