# ADR 0007：M0 无 Range 长音乐与静态交付

状态：本地原型已实施，依据已授权 WP03B；负责人明确选择“云端稍后，先交付本地测试包”。无长期自动测试。实际云端DEFERRED_BY_OWNER；人工音质、真机与 M0 负责人门禁不代签。

独立 Media 入口使用 HTMLMediaElement + 每元素唯一 MediaElementAudioSourceNode，接入现有 Music Bus/Master/UserGain。不开整首 AudioBuffer、不引入 WASM/新音频引擎。支持显式 direct 与整文件 Blob，默认 direct，失败清理后再由明确选择/重试切换；不下载所有格式、不卡在无限自动重试。原生普通 loop 不宣称 gapless 或精确 seek。

真实母版为已固定 Hash 的 CC0 Kimiko Ishizaka Aria，299.52s/96kHz stereo。以官方固定 Opus 工具产生名义192/256/320kbps VBR并记录实际字节/平均码率及参考解码；码率不是质量批准。额外明确裁剪的短片段仅作普通回绕/电平匹配试听，按源帧裁剪后交成熟编码器，既不切压缩字节也不改变母版。完整无损母版不进入静态 dist（超过25MiB）；不静默降低母版。

Blob 默认压缩驻留上限16MiB、准备峰值48MiB，输入/副本/Blob/活动引用分开；先预留、失败/取消释放，object URL撤销、src清空/load、节点断开和监听器清理。浏览器内置缓冲不可精确测量。direct 用同源限定 URL，HEAD 检查重定向/声明大小，实际以播放Promise、playing、音频时钟及Analyser信号验证；canplay/canPlayType不是独立成功证据。

完整 M0 静态目录包含 Buffer/three/QC/200资源/音乐页面和合法产物；默认无Worker脚本、无R2/KV/D1、无SPA兜底、无授权网络。Cloudflare官方2026-11-30复核：Free20,000文件/25MiB单文件，Range返回完整200；检查全部目录及25MiB/25MiB+1、20,000/20,001边界，不将超额fixture部署公网。

优先裸 Workers Static Assets 发布，准备固定 Wrangler CLI（4.169.1，MIT OR Apache-2.0，https://github.com/cloudflare/workers-sdk）仅开发部署工具；传递依赖与原生workerd另审计，不进入Web。当前未发现已有Cloudflare认证；完成可审阅静态产物后再处理必要登录。现有 Sites 默认私有身份门禁不能作为“无运行时授权网络”的验证替代，不因此创建额外服务或改变访问范围。

来源：https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/ 、https://developers.cloudflare.com/workers/platform/limits/ 、https://developers.cloudflare.com/workers/static-assets/headers/ 、https://html.spec.whatwg.org/multipage/media.html （2026-11-30读取）。

实际实现补充：WebKit在无Range VBR长曲上报告的362.62s与独立QC的299.52s不同，direct/Blob均如此；Chromium在canplay可暂为Infinity。不能以原生时长估算等同不支持。保留declared/native时长及匹配标记，以canplay/error、真实play Promise、媒体时钟和Analyser信号验证短功能；精确seek不暴露，全曲尾部/音质仍负责人待测。

Wrangler的未使用Images模拟依赖sharp被明确从miniflare传递图移除，避免LGPL libvips；无第三方源码修改、无新安装脚本授权。当前343条宿主依赖0缺SPDX，全文缺项如实列出，npm audit当前0告警；不宣称RustSec或发行许可完成。

Cloudflare现支持未登录临时账号，但其静态单文件上限5MiB（官方claim-deployments文档2026-11-30读取），小于本次所有长曲和PCM对照。不能用裁短/降质/只部署音频子集冒充完整WP03B。因此准备并检查完整包后，实际发布仍需负责人完成账号登录；未创建临时账号，也不自动接受新的云服务条款。
