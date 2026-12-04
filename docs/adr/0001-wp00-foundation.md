# ADR 0001 WP00 工程边界与依赖准入

状态：已接受；依据 2026-11-30 用户明确批准并要求实施的完整 WP00 计划。

采用 pnpm/Cargo 单仓库。仅 contracts、runtime-core、project 和 schema-codegen 为当前模块。Demo 独立归档，Studio/Backend/Compiler 等在对应工作包建立。

Schema Draft 7 为序列化数据唯一来源，json-schema-to-typescript 生成 TS，typify 生成 Rust。宿主函数契约单独用 TS 定义。生成器及 AJV、测试、打包工具仅用于开发期；contracts 零运行时依赖，Core 仅依赖 contracts。生成结果提交，CI 重新生成并比较，不手写另一份 Rust 数据模型。

工具候选与上游：TypeScript (Apache-2.0, https://github.com/microsoft/TypeScript)、ESLint/typescript-eslint (MIT, https://github.com/eslint/eslint, https://github.com/typescript-eslint/typescript-eslint)、Vitest (MIT, https://github.com/vitest-dev/vitest)、Playwright (Apache-2.0, https://github.com/microsoft/playwright)、esbuild (MIT, https://github.com/evanw/esbuild)、AJV/ajv-formats (MIT, https://github.com/ajv-validator/ajv, https://github.com/ajv-validator/ajv-formats)、json-schema-to-typescript (MIT, https://github.com/bcherny/json-schema-to-typescript)、typify (Apache-2.0, https://github.com/oxidecomputer/typify)、serde/serde_json (MIT OR Apache-2.0, https://github.com/serde-rs)。精确安装版本、传递依赖及产物检查随后写入台账；不把上游直接依赖许可视作完整传递审计结论。

替代方案：手工维护两套类型易漂移；通用运行时 Schema 引擎会扩大 Core 包体；quicktype 可同时生成两种语言，但本任务采用已批准的两个专用生成器。类型生成不替代数值、引用、图和预算验证。

Rust 使用官方 rustup，CARGO_HOME/RUSTUP_HOME 位于忽略的 .tools 中；安装器校验官方 SHA-256，--no-modify-path，版本解析后数值锁定，未来 CI 不跟随 stable 漂移。

Rust 的完整结构校验采用 jsonschema 0.33.0（MIT，https://github.com/Stranger6667/jsonschema），关闭默认 HTTP/文件引用解析，只读取内嵌可信 Schema。相比手写 Draft 7 约束解释器，可保证与开发侧 AJV 使用同一 Schema；仅进入 Rust 工具，不进入 Web。uuid 仅支撑生成类型中的 UUID serde。ESLint 选用当前受支持的 10.x（与 typescript-eslint peer 范围核对后锁定）；不沿用 Demo 已停止支持的 9.x。

生成的 Rust pattern 类型使用 regress 0.11.1（MIT OR Apache-2.0，https://github.com/ridiculousfish/regress），故在 project 显式声明，未进入 Web。规范化根 Schema 先提取可达 definitions，避免生成器根 title 与同名 definition 冲突；规范化不是第二份手工模型。

本机应用内 Node 启用 macOS Library Validation，不能加载 Rolldown N-API（实测 different Team IDs）。保留现有 Node/pnpm，同时可用 setup:node 下载并校验同版本官方 Node 至 .tools/node；单测入口优先使用该本地 Node，CI 用官方 setup-node。未修改依赖原生二进制签名或系统安全设置。

Vitest 5.1.2 的 Vite peer 明确兼容 ^6.4.0 / ^7 / ^8；本工程显式锁定维护版本 Vite 7.3.8，并关闭自动安装 peer、启用严格 peer 校验。必要 peer 已在根 manifest 显式提供，未使用的可选 Lightning CSS 不安装。这样避免 Vite 8 的强制 MPL CSS 依赖或 Vite 7 的可选 CSS peer 自动安装。测试范围和期望不变，重新运行所有测试；不通过删除测试规避门禁。Vite 仅是单测宿主，生产 bundle 使用 esbuild。

WP00 不包含真实音频、授权服务器、原生宿主或正式 Studio。包体仅记录当前骨架实测，不能标记 T08/M0 通过。
