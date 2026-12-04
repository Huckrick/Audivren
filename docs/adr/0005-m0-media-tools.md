# ADR 0005：M0 成熟媒体工具链与无损母版

状态：接受，依据已授权 WP03 与规格默认宽松许可政策。无许可例外。

项目内隔离构建官方 libogg 1.3.6、libopus 1.6.1、libopusenc 0.3、opusfile 0.12、opus-tools 0.2。libopusenc 0.3 位于官网 development releases 栏，但为上游正式发布归档，修复 0.2.1 的断言/未初始化问题；作为 M0 候选进行真实往返验证，不据此宣布生产音质通过。各库采用随包 BSD 许可，固定官方 SHA256，安装到 .tools/media，不进 Git 或 Web bundle。源码/校验和锁见 tools/media/sources.lock.json；修改为零，静态链接 CLI，仅系统动态库；opusfile 关闭 HTTP/openssl，opus-tools 关闭 FLAC。编译器为宿主 clang/make，平台记录为实际构建系统，不宣称跨 OS bit-identical。

Rust 用 hound 3.5.1（Apache-2.0，https://github.com/ruuda/hound）和 claxon 0.4.3（Apache-2.0，https://github.com/ruuda/claxon）读取 WAV/FLAC；两者无传递 Rust 依赖。SHA-256 用成熟 sha2。Symphonia 的 MPL 许可需专门审批，当前无需引入；FFmpeg 会带来额外编译特性/许可审查，当前不用。输入不接受有损母版，不重写编码器、重采样器或 DSP。

Rust CLI 有界读取、帧/通道/时长限制，编码调用固定项目工具路径和白名单参数；原始文件保持，输出 staging 校验后提交。QC 含原始/目标 Hash、版本与参数、真实参考解码帧/电平/峰值/边界，未测 true peak/听感不得伪称通过。短敏感 Loop 使用 PCM 例外，浏览器 100 次回绕另验。

真实音乐候选：Kimiko Ishizaka 的 Open Goldberg Variations，CC0，无损 FLAC 母版来自 Wikimedia 文件页，校对上游作者声明与具体文件许可。大型母版仅存在忽略的本地素材缓存，提交下载锁/Hash/来源和必要短样本；发布仅授权可再分发产物。Kenney 的 12 条 CC0 原始 WAV 已从作者在 OpenGameArt 的发布包取得，保留原 readme/逐文件 Hash；自制合成信号明确标注，不冒充真实录音。

许可复核修正：opus-tools 源码归档包含 GPL 的 opusinfo，初次试编译曾构建这个未用工具。最终脚本只 make opusenc/opusdec 并仅安装两个明确的 BSD 目标，opusinfo/opusrtp 排除且旧本地试验二进制清除。原始 COPYING 全文保留（其中含排除组件的 GPL 文本），台账区分“归档中的额外许可证”和“实际构建/分发组件”，不把整个归档误报为纯 BSD。最终重新验收前不提交或分发原生二进制。
