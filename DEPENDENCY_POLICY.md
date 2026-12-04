# 依赖准入与报告

所有直接依赖精确锁定，提交 pnpm-lock.yaml 与 Cargo.lock。新增/升级需记录 ADR、用途、替代方案、上游、SPDX、传递依赖、链接/分发位置、修改、NOTICE、实际包体与漏洞检查状态。用户已批准当前 WP00 工程计划；其范围内工具选择见 ADR 0001。后续功能不由此获得授权。

contracts 无运行时依赖；Core 仅允许 contracts。构建/测试依赖不得进入生产 ESM。esbuild 是唯一允许执行安装构建脚本的 npm 包，其余默认不允许。CI 使用冻结锁文件，不隐式升级。

`pnpm run dependencies:report` 调用固定 pnpm 的许可证扫描，盘点当前宿主实际可达 npm 图；Cargo 读取完整锁定 metadata，复制实际随包提供的 LICENSE/NOTICE/COPYRIGHT，生成 reports/dependencies.json 与 CycloneDX SBOM。报告明确记录未随包提供全文的依赖；SPDX 标签不是全文或法律审核的替代。其他 npm 目标平台的可选二进制保留在锁文件中，发行前必须在相应宿主重新审计。

MIT/BSD/ISC/Apache-2.0 优先；GPL/AGPL 默认拒绝。MPL/LGPL 或特殊条款需针对实际组件与分发范围单独审查。多许可采用可用的许可分支并保留相应声明；不得把依赖自身权利替换为产品专有条款。当前 r-efi 为锁定的目标平台依赖，选择 MIT 分支；不采用其 LGPL 选项。

`pnpm run audit:dependencies` 运行固定 pnpm 的 registry 漏洞扫描；结果与退出码原样记录。Rust cargo-audit 尚未纳入 WP00 安装，明确为 NOT RUN，发行前需锁定扫描工具并完成 RustSec 审查。没有漏洞证据时不得填写“安全通过”。

Node/Rust/Chromium/Playwright 随带 FFmpeg 仅供本地开发测试，不进入仓库、Web bundle 或发行物；若未来分发这些二进制，需要单独审核它们的许可和完整 NOTICE。当前没有生产编解码器依赖。

WP03 在项目内构建 BSD Opus/libogg 工具链，锁定官方源码 SHA-256；不复制第三方实现到业务源码，不将原生工具装入 Web 入口。原生依赖也纳入统一报告（ecosystem=native）与许可原文；开发依赖 three 只随场景示例进入其宿主包。当前未发布本机编译的原生二进制；未来分发须按目标平台审核和保留全部通知。

WP03B 固定 wrangler4.169.1（MIT OR Apache-2.0）仅用于静态部署，其传递依赖纳入统一报告。移除 miniflare5.20261127.1-beta 的未使用 sharp Images 模拟分支（pnpm override），避免引入 LGPL libvips；未修改第三方源码，Images 本地模拟不受支持。workerd（Apache-2.0）仅属工具，使用锁定可选平台包的 wrapper，未批准/执行其 postinstall 自动下载脚本；安装 allowBuilds 仍只有 esbuild。不存在 Images/R2/KV/D1 实际服务绑定。
