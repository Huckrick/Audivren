# M0 Rust 媒体 CLI（WP03）

安装 `pnpm run setup:media` 从锁定官方归档构建；仅已验证的 POSIX 构建入口，Windows 未验证。clang/cc、make、tar、curl 来自宿主；不修改全局 shell，不需要 FFmpeg/系统 pkg-config。每个源码 SHA 不匹配直接拒绝，原文许可在 tools/media/licenses；原生 CLI/binaries 缓存忽略。

`pnpm rust run --locked -p audivren-media -- probe <项目相对 WAV/FLAC>` 返回原始 Hash、真实帧/声道/采样率、理论 PCM、RMS、sample peak、DC、首尾帧。只读无损 WAV/FLAC；输入 ≤256 MiB，PCM ≤256 MiB，≤10 分钟，1–2 声道，8–96kHz。拒绝符号链接、点段、绝对路径、有损母版、非有限 PCM、无样本计数的 FLAC。大型音乐母版只供本地 Rust 处理，网页禁止整曲 Buffer decode。

`pnpm rust run --locked -p audivren-media -- build <请求 JSON>`：

```json
{"source":"tests/audio-golden/kenney/click1.wav","outputDir":".tools/my-media","codec":"opus","bitrateKbps":96,"licenseRef":"kenney-ui-cc0"}
```

codec 为 opus 或 pcm。Opus VBR/complexity10，固定 sourceHash 派生 Ogg serial，剥除原始私有标签；官方 opusenc 负责重采样/编解码，opusdec 回到源采样率验证有效长度。编码参数只允许 32–320 kbps 整数；不是质量批准列表。输出报告包含 source/target Hash、工具版本/二进制 Hash、参数、实际字节、原始/参考 PCM、电平变化与 QC 状态。相同宿主/工具链复现字节已测，不保证任意平台一致。

PCM 请求不填 bitrateKbps，可填 `loopFrames:{startFrame:0,endFrame:4800}`，输出 Float32 WAV 保留解码样本。敏感短 Loop 不走有损编码；Opus+loop 明确拒绝。有效 Loop 为源采样率整数半开区间。原始文件不覆盖，产物在同目录 staging 写完并 sync 后用原子硬链接发布为 Hash 文件；相同已有 Hash 必须字节相等，失败清理 staging，不破坏旧产物。输出 JSON 不自动覆盖已有报告。

WP03B 可显式传 `trimFrames:{startFrame,endFrame}`，先按无损源采样率半开整数帧裁剪，再编码。保留inputPcm完整源信息、trimFrames和sourcePcm裁后信息，Loop区间相对裁后音频；空/反向/越界裁剪拒绝INVALID_TRIM。不会切压缩字节或隐式改变整曲。

原生子进程只调用固定本地工具、固定白名单参数，无 shell；最多120s，超时 kill/wait。CLI 成功 stdout JSON ok=true，错误 stderr JSON ok=false/退出1；不输出输入机器绝对路径。请求与公开报告不得包含私人许可凭证或秘密。

`pnpm media:verify` 构建并真实检查 12 条 Kenney CC0 录音、立体声信号、PCM Loop；原始 Hash、长度/声道、电平差（≤1dB）、同宿主可复现；`pnpm test:browser` 再验证实际解码和100次 Loop 逐采样回绕。A/B 在 `/m0/qc/`，B 补偿测得电平差，用户音量默认−12dB；素材大小、音频包体与 JS 包体分开。

sample peak 不是 true peak；带宽/true peak、Solo/混合/真实场景听感和 Android/iOS 真机仍需复核。报告明确 PENDING/NOT MEASURED；自动检查不能证明编码透明。当前为 M0 CLI，未实现 Studio 导入 UI、正式媒体缓存/Compiler 或精密 Streaming。
