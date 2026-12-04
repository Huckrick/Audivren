# ADR 0010：WP06 Studio 与受限编辑宿主

状态：依据负责人明确授权实施至 WP06。React/TS 与 Tauri 2 是已批准的架构选择，无需重复请求批准。

Studio 的 Command Model 是唯一编辑入口，持有工程文档、Undo/Redo、revision 和自动保存；双 Explorer 与所有编辑区读同一模型。Rust 宿主持有工程根与稳定 ID 注册表，原子保存/恢复，复制导入 WAV/FLAC、读取媒体元信息/峰值、调用既有 Compiler。音频路径和 IPC 路径均限定根、拒符号链接/穿越；不执行工程脚本。选择外部文件/工程必须通过原生文件选择器或浏览器用户主动选择文件。

新增第三方仅限 Studio/开发：React/react-dom 19.3.1（MIT，官方 npm 元数据核验），@types/react19.3.3/@types/react-dom19.3.0（MIT），@tauri-apps/api2.13.0（MIT OR Apache-2.0）；Tauri/Rust 构建支持、rfd 原生选择器、tiny_http 本地开发 HTTP、getrandom 随机能力将在安装前核验并固定版本。所有传递版本写锁文件、扫描许可证/来源。React及Tauri不得进入任何 SDK 入口；three 仅进入宿主3D预览/导出场景。

Tauri 白名单 typed dispatch，独立 capability 限主窗口，禁止远端导航、shell、任意 fs 插件权限。大文件走受限资源协议，不通过 JSON/base64 PCM。浏览器开发模式复用相同 Rust 编辑服务，loopback 绑定、随机会话能力、严格 Origin/Host、请求上限、构建取消/状态；它不随导出 Runtime 分发。可视化产物构建包含完整 HTML/JS/three、音频、SDK 和署名，Compiler 统计全部文件与最大文件，Range 不作播放前提。

试听读取同一次 Compiler 的 manifest/Bank，调用正式 Standard/Media/Spatial Runtime；不会另写 UI 播放语义。编译缓存、进度与 QC 为真实结果。Profiler WP07 未实现，界面仅呈现当前可观测 Voice/PCM/错误，不伪造 CPU 或全部内存。人工作品品质、目标真机、长期与云端仍待负责人验收。
