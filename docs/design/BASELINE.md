# Studio 设计基线与范围差异

当前参考为归档 app 源码及 ui-baseline 中精选 v6 截图，较早的 dark/liquid/blackglass 探索仍留在原 .work，不作为额外功能需求。

## UI 方向

深色灰阶画布和玻璃面板、白色主按钮；蓝色用于波形/选择，绿/黄/红用于状态。桌面以双 Explorer、中央 Source/Event/Bank/Sync/3D 编辑区、右 Inspector 为主体；底部 Transport 与统一时间轴性能曲线。保留中文/英文、键盘反馈、减少动态效果设置和窄屏抽屉方向。品牌名称从集中配置读取。

WP06 实现时提取最终有效 token/组件层，整理 Demo 中多轮 CSS 覆盖；业务状态由正式工程 Command Model 和 Runtime 驱动。双 Explorer 是同一模型的两个视图，属性编辑不能仅更新局部 useState。

## 功能对应

| Demo 展示 | V3.1 正式处理 |
|---|---|
| 模拟播放位置、随机波形 | WP01 后真实 Backend；WP03 后真实峰值缓存 |
| 19.6 KB、构建成功 toast | 实际 Compiler/包体报告；无结果时显示未测 |
| Reviewed/QC passed/validated | 实际自动检查及负责人听测状态 |
| Godot Native/GDExtension | 不属于 P0/P1 官方功能，单独立项 |
| Worker Streaming/无缝长 Loop | 普通 Media BGM 在 WP03B 验证；精密 Streaming 为 P2 |
| Snapshot/Blend/VCA/虚拟声部 | 按规格阶段，不能直接迁入 P0 |
| Voice Graph/CPU/内存/吞吐 | WP07 接真实遥测，估算与实测分别标识 |
| 通用事件节点图 | WP06 容器树、动作列表和轻量时间轴，不扩成通用脚本语言 |
| Service Worker/PWA | 不作为音频播放或纯静态部署的前提 |

移动截图是布局参考；完整移动 Studio 不是当前范围，也不等于 iOS/Android 真机音频已验证。
