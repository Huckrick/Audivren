# ADR 0004：独立空间模块与宿主 three

状态：接受，负责人已授权 WP02，采用规格指定的 Web Audio + three adapter 路线和 MIT 默认准入政策。

空间入口单独组装 portable SpatialScene、原生 Panner 扩展和 Buffer Runtime。Micro 不导入空间实现。Core 计算 inverse 距离曲线与可选锥形增益；原生 Panner 固定 rolloffFactor=0、全向 cone，空间增益仅应用一次。2D Voice 不创建 Panner。equalpower 与 HRTF 真实节点分别验证，HRTF 默认最多 8 个物理 Voice，超限拒绝。

adapter 使用 Object3D 的结构接口 matrixWorld/updateWorldMatrix，不导入 three 运行库、不接管 render loop，不解释 Event。世界位置按 unitsPerMeter 换算，世界 -Z/+Y 为朝向/上方向，归一化去除缩放。绑定显式 dispose；解绑 emitter 停止关联实例并清除宿主引用。监听者解绑重置默认姿态。

仅为真实场景/测试安装 three 0.187.0（MIT，npm/mrdoob/three.js，未修改，无第三方 npm 运行依赖，包解压约 21 MB）。它是开发依赖，输出仅在 examples/three 场景包中；不进入任何音频 SDK 入口或 adapter。上游 https://github.com/mrdoob/three.js ，API https://threejs.org/docs/pages/Object3D.html 。不用 @types/three，避免为结构 adapter 引入物理/压缩等无关类型依赖。

替代：直接 three.PositionalAudio 无法共享 Audivren 的 Event/Bus 所有权且易重复空间化；因此不采用。测试使用上游真实 Object3D/Camera 验证父变换，浏览器离线量化声道与衰减，live HRTF 检查实际输出。人工方位/音质与目标真机仍为 PENDING。

来源：https://webaudio.github.io/web-audio-api/#PannerNode （2026-11-30 查阅）；固定版本与许可全文由依赖报告记录，场景包大小单列。
