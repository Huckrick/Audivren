# M0 普通音乐与完整静态交付（WP03B）

这是独立 Media 原型入口，供负责人在 WP03B 手测。尚未实现正式 Event/Bank Media 语义、精确 seek、gapless、AAC 回退、Studio 或桌面壳；没有成功空实现替代这些能力。

```ts
import { createMusicRuntime } from '@audivren/runtime-web/music';
const result = createMusicRuntime({
  baseUrl: './music/', mode: 'direct',
  catalog: [{ id: 5001, url: '7a66260a80ffcc86c6c45be07c2c3999cda973aee8d829fa39557be0b89fd816.opus', mime: 'audio/ogg; codecs=opus',
    bytes: 8175887, targetHash: '7a66260a80ffcc86c6c45be07c2c3999cda973aee8d829fa39557be0b89fd816', durationSec: 299.52 }],
});
// 必须处理 Result。音乐目录可由 RuntimeManifest.assets 的选定 media variant 映射。
```

用户手势中尽早 `unlock()`；显式 `prepareMusic(id, token?)` 就绪后，另一次点击 `playMusic(handle,{loop:false,fadeMs:50})`。如果被浏览器拦截，返回 AUDIO_LOCKED 并提示重新点击；不无限自动重试。支持 `pauseMusic`、同句柄 `playMusic` 恢复、`stopMusic(handle,fadeMs)` 淡出后暂停/归零、`releaseMusic` 幂等释放、`dispose` 等待已拥有异步任务。句柄带 generation 且不复用失效 ID。

单曲准备约束：切曲或切换模式先释放旧曲；并发/第二首准备返回 VOICE_LIMIT。direct 默认只对选中文件 HEAD 预检，再交原生元素读取同源相对 URL；不会为它额外全文件 fetch/hash 或转为 AudioBuffer。HEAD 不是 direct 实际缓冲的硬预算；浏览器可能完整下载，内部媒体缓冲不可观测。

Blob 显式有界 GET 所选文件，核对长度与 SHA256，再创建 Blob/object URL。默认单曲16MiB、准备峰值48MiB；输入、临时副本、Blob分别记账，准备前按最坏3×压缩字节预留。取消/超时后对外及时失败，内部任务实际结束后才清除在途预留；旧任务期间不接受下一首。超预算返回 BUDGET_EXCEEDED，不自动降码率。direct/Blob 指向同一个已选变体，不同时下载所有格式。

每元素只创建一次 MediaElementAudioSourceNode，连接 MusicGain → Music Bus3 → Master1 → UserGain → 输出。模块不调用 decodeAudioData，不拥有整曲 PCM AudioBuffer。释放时 pause、清空src/load、移除监听器、断开全部自有节点、撤销URL，外部 AudioContext 留给宿主关闭。context关闭后模块释放并拒绝新操作。默认自建context由 runtime.dispose 关闭。

`inspect()` 给出当前元素、节点、监听器、异步任务、Blob/输入/副本与峰值账本。direct/blob 能力在真实原生play Promise成功后置真；测试再用独立Analyser检测非零信号和媒体时钟推进。ordinaryLoop只在实际观察到原生时间回绕后置真；seek一直为false。它们不是全曲听测或平台支持承诺。

无 Range Ogg 的原生时长可能是 Infinity 或 VBR 估算。当前 Playwright WebKit 将299.52s母版的一档报告为362.62s，direct和Blob均如此；Chromium也曾在canplay时为Infinity、稍后更新。准备门禁因此使用真实canplay/error，而时长与QC源时长分别记录，`nativeDurationMatchesManifest` 明示差异。界面显示QC源时长；不伪造原生时长、不开放精确seek。全曲尾部、音质与真Safari/iOS行为仍待负责人确认。

## 音乐与品质样本

`pnpm music:fixtures` 下载/复用锁定CC0无损FLAC，校验81,737,255B及SHA256后交Rust管线。完整母版96kHz stereo、299.52s；不进入Git或Web。官方Opus工具生成名义192/256/320kbps VBR，实际平均约218.37/279.95/341.59kbps，实际8,175,887 / 10,481,389 / 12,789,247B。VBR不是码率上限，均保留实际字节/QC，不自动降质。

三档20秒片段及20秒Float32 PCM参考均在源帧[11,520,000,13,440,000)裁剪，参考15,360,068B。另有1秒普通loop检查片段。裁剪在无损PCM进行后再交成熟编码器；没有压缩字节切片。页面按参考解码RMS差补偿Music Bus，初始用户音量−12dB。生产素材品类覆盖、true peak、频谱、编码透明度和人工质量仍PENDING，单首钢琴不代表全素材验收。

生成器可复用已核对源/目标Hash和参数的QC产物；`pnpm music:fixtures --fresh` 重做编码。报告位于 reports/WP03B/music-qc.json；自动浏览器检查窗口只有数秒，不播放整首或执行一小时soak。

## 完整静态包

`pnpm build:static` 清理并重建专属 `.tools/m0-site`，包含 Buffer、three、QC、200资源、Loose/Pack、音乐、许可证/署名、404和版本凭据。没有Worker脚本/R2/KV/D1/SSR/Service Worker/COOP/COEP/SAB要求。所有资源相对基址；_headers设置Opus/WAV MIME及哈希Opus immutable，HTML/JSON可重验。自定义404明确返回缺失，不配SPA兜底。

`pnpm deployment:check` 遍历全部文件、拒绝符号链接/源码/母版/秘密扩展，校验音乐Hash/字节和完整目录。报告 scope=complete-m0-site，记录25MiB/20,000硬限制、总大小、最大文件及版本。T19通过元数据单测检查25MiB/25MiB+1、20,000/20,001边界；不上传超额测试文件。

`pnpm preview:m0` 在回环地址4173提供完整包，Range故意返回200/完整文件；`pnpm deployment:verify --url=http://127.0.0.1:4173/` 完整GET核对所有部署文件Hash/MIME及404/版本，每个音频请求带Range仍要求200和完整文件；仅Content-Length不冒充实收字节。

`pnpm package:static` 在核对目录清单/Hash后创建 `.tools/audivren-m0-wp03b.zip`。只上传该目录/包，不上传整个私有源仓库或母版。

## Cloudflare

固定Wrangler4.169.1仅属开发依赖。assets-only配置位于 tools/deploy/wrangler.jsonc；封装命令只允许已审阅的静态目录，不增加任何动态服务绑定。配置/缓存/认证/日志全部进入忽略的 `.tools/cloudflare/`，不更改全局shell，也不提交秘密。

```sh
pnpm cloudflare login                # 负责人在浏览器完成Cloudflare登录
pnpm build:static
pnpm cloudflare deploy --dry-run
pnpm cloudflare deploy
pnpm deployment:verify --url=https://实际地址.workers.dev/
```

实际云端验证需要账号认证。Wrangler提示的临时账号仅允许单文件5MiB，无法承载本次三档长曲/PCM参考；因此不创建临时账号、不为其缩小质量样本。当前无认证时，实际Cloudflare保持NOT RUN/PENDING，不把本地200-only当云端完成。认证后再验证相同buildId，不能部署完就假定播放成功。永久发布/CI仍用负责人自己的账号；Web播放不需要运行时Cloudflare认证。

官方核查日期2026-11-30：[Free限制](https://developers.cloudflare.com/workers/platform/limits/)、[Static Assets无Range行为](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)、[自定义响应头](https://developers.cloudflare.com/workers/static-assets/headers/)、[临时账号限制](https://developers.cloudflare.com/workers/platform/claim-deployments/)。将来的发布必须复核这些可变限制。
