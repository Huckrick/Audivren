# ADR 0008：负责人授权继续到可视化闭环

状态：已接受，依据负责人最新明确指令“走到WP06，没有可视化我也没法测”。

V3.1 §16 原先要求先确认M0再开始Compiler/Studio；负责人已明确调整执行顺序，授权依次实施WP04→WP05→WP06，以可视化闭环辅助实际测试。云端部署仍按前一决定DEFERRED_BY_OWNER；人工听测、全曲/长时、真机和M0签字仍PENDING。没有豁免音质/预算/安全要求，不把开发进度写成这些验收已通过。

WP04：crates/compiler提供受限工程输入、稳定uint32 registry（保留tombstone）、所有Bank分支可达裁剪、成熟媒体管线与Hash缓存、manifest/Bank/SDK常量/报告/静态配置。staging完成校验后发布不可变buildId目录，再原子更新current.json；取消/失败不破坏旧构建。Core资源管理器与Bank事务在已有测试基础上审阅并去除M0单事件限制、通过小型engine契约组合，不复制第二套音频引擎。

WP05：在独立Standard入口实现P0动作/容器、确定PRNG、参数覆盖、逻辑/物理Voice与暂停恢复。Micro入口保留；缺能力明确拒绝。公开Schema补齐实际需要的绑定/分支字段并重新生成TS/Rust类型，不把可执行语义偷偷塞进未定义扩展字段。测试包括Delay在音频暂停时保留余量、Layer容量事务、rate积分offset、迟到回调、Bank拥有权与参数不重抽素材。

WP06：apps/studio-ui为React/TS，apps/studio-tauri为Tauri2白名单宿主，Rust项目/媒体/构建服务被复用。按原Demo设计方向做双资源树、中央工作区、Inspector和Transport，所有编辑通过可撤销Command Model；实际保存/恢复/导入/波形/同Runtime试听/构建/three播放，不能用模拟指标或假按钮代替。浏览器开发预览可提供同一受限Rust宿主的本机入口，正式桌面IPC不暴露shell或任意路径。

依赖随实际工作包引入、锁定和审查。WP04复用现有serde/jsonschema/media/sha2，不新增第三方运行库。WP06才引入React/Tauri及波形组件；大型PCM不经JSON/base64 IPC。不进入WP07、Native、精密Streaming、付费服务或公网部署。

WP04实测决策：保留M0事务实现的既有一致性用例后，将其重构为通用BankManager，小型M0适配器继承它；新增多分支准备租约与慢子项/失败回滚测试。Rust采用现有serde_json的float_roundtrip以修复真实录音QC报告缓存后不一致；新可选licenses/asset trimDb字段由同一Schema生成TS/Rust，非零trim使用必要feature避免旧执行器忽略。未新增第三方版本。
