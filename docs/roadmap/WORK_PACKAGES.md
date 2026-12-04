# 工作包与阶段门禁

负责人最新明确授权连续执行到WP06，以可视化Studio辅助测试。按ADR0008调整M0人工确认与实施顺序，云端延后、听测/真机/长时/M0签字仍待补；WP07以后需另行安排。完整输出与T01–T19仍以根DEVELOPMENT_SPEC为准。一小时自动测试保持停止。

| 顺序 | 工作包 | 依赖与验收 |
|---|---|---|
| 0 | WP00 | 工作区/Schema/类型/fixture/Mock/CI；T01 与 T13 的基础部分 |
| 1 | WP01 | WP00；真实 Buffer、unlock/stop/gain/Bus/ended 与体积基线 |
| 2 | WP02 | WP01；three 世界变换、空间化、唯一衰减、解绑 |
| 3 | WP03 | WP00；媒体 CLI、编码/解码 QC/短 Loop、人工听测 |
| 4 | WP03A | 01/02/03；T17、200 唯一素材、100 次切场景、1h soak、Android/iOS 真机 |
| 5 | WP03B | 01/03/03A；T18/T19、无 Range direct/Blob、高品质音乐及真实静态部署 |
| 6 | M0 决策门 | 负责人依据实测、听测、真机、静态部署证据确认；AI 不代签 |
| 7 | WP04–05 | 正式 Compiler/Bank/资源治理、容器与参数、可选 Media |
| 8 | WP06 | 导入→可视化编辑→同 Runtime 试听→构建→three；正式 Studio |
| 9 | WP07–09 | 生产治理/Profiler、官网、Tauri 完整 Web 游戏离线壳 |
| 10 | WP10 | SDK/协议/社区接入、Electron 样例、许可证与发布回滚 |

原生宿主/原生引擎插件/精密 Streaming 各自独立立项；不创建预留生产代码或依赖。M0 先用最小 HTML/CLI，不提前扩展正式 UI。缺环境记录 NOT RUN，缺人工确认记录 PENDING，不能把 mock、桌面模拟或浏览器 WebKit 替代真机证据。
