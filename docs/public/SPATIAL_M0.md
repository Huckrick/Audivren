# M0 空间入口（WP02）

独立 `@audivren/runtime-web/spatial` 的 `createSpatialRuntime(options)` 继承 Buffer API，增加 `createEmitter(config)`、`setEmitter(id,pose)`、`setListener(pose)`、`removeEmitter(id)`。`postEvent(id,{emitterId})` 选择空间 Voice，省略则仍为 2D，无 Panner。HRTF 默认物理上限 8，超限返回 VOICE_LIMIT，不偷偷切算法。配置只在创建时选择。

config = `{model:'equalpower'|'hrtf',refDistance,maxDistance,rolloff,cone?}`。距离 gain = ref / (ref + rolloff × (clamp(distance,ref,max) − ref))，超过 max 保持末端增益。cone 可选 `{innerDegrees,outerDegrees,outerGainDb}`，按完整夹角从内到外线性插值振幅，单位角度 0..360，缺省全向。Core 唯一计算距离/锥形 gain；Web Panner rolloff=0、cone=360，距离 GainNode 应用结果一次；保留基础 VoiceGain/Bus/UserGain。移动距离增益平滑 20ms。

Pose 为右手米制，`position/forward/up` 三元组。Core 拒绝 NaN、零向量或平行基向量，正交归一化方向。每个 AudioContext 的原生 listener 是全局状态，因此同时只能有一个 Audivren 空间 owner；宿主不要同时使用 three.PositionalAudio 操作同一 Context 的 listener。非空间 Runtime 可共享 Context，所有权规则不变。

Firefox Listener 尚无对应 AudioParam 的路径使用原生 setPosition/setOrientation；仅即时更新，未来时刻请求明确 UNSUPPORTED_FEATURE，不用即时调用冒充未来调度。WebKit 原生 interrupted 状态映射为契约 suspended，仍需真实手势恢复且不得带锁播放。

`createThreeAdapter(audio,{unitsPerMeter:1})` 接受 three Object3D/Camera 的结构接口，读取更新后的 matrixWorld，不导入 three 本体。`bindListener(camera)`；`bindEmitter(object,config)` 返回 `Result<{id,dispose}>`；在宿主 render loop 调用 `update()` 并处理 Result；适配器不自己创建帧循环。世界 -Z 是 forward，+Y 是 up，世界基向量在 Core 归一化，位置除以 unitsPerMeter。父变换包含在内，未变对象不重复提交；每个 binding 重用 Pose/比较缓存。

Emitter 绑定的 dispose 幂等，移除宿主对象引用、停止相关逻辑实例；等待 native ended 才释放 Panner 与资产引用。`unbindListener()` 丢弃相机引用并重置默认姿态。场景退出先 adapter.dispose()，再 runtime.dispose()。2D Micro 没有空间实现；例子自带的 three renderer 体积与 SDK 分开。

验证台：`pnpm dev:m0` → `/m0/three/`。自动化量化左右翻转、监听旋转、2 倍距离 0.5 振幅、8 HRTF 上限、解绑清理及真实 WebGL 场景；不是声卡、HRTF 听感或真实 GPU/移动设备性能认证。

## Studio 试听

- **Mixer → Source Positioning Preview** 选择普通 Buffer 音频素材，用固定在听者一米处的双耳点声源调整方位角和仰角。试听复用关联单音源 Sound 的混音路由。各素材的角度在当前 Studio 会话中独立保留，复位后回到正前方。使用 Media 播放的长曲保留原有播放器入口。
- **Game Scene 3D Audition** 选择 Event，移动右手米制的发声体，或转动听者。复位将发声体放到听者正前方一米并归零听者朝向。距离曲线和试听增益都调用 Core 的同一计算。RTPC 在 **Parameter & Curve** 编辑，Studio 的实时参数可试听已有 Event／Sound 绑定。
- 引擎通过 `createEmitter` 设置距离、滚降和可选锥形参数，通过 `setEmitter`、`setListener` 更新世界坐标。Studio 的位置、视角和混音台素材方向是试听状态。游戏侧的参数绑定沿用工程已有的 RTPC 契约。 [Audiokinetic 的监听者相对定位与距离衰减](https://www.audiokinetic.com/download/documents/WwiseProjectAdventure_en.pdf#page=44)
