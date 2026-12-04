# WP01 至 WP06 执行台账

负责人已授权连续推进，最后提供能实际试听的 M0 验证台。仅最小 HTML/CLI，不提前建设 Studio。

最新负责人要求继续到WP06，以可视化完成实际测试。按ADR0008调整实施顺序，M0未验项保留；不把继续开发视作负责人音质/真机签字。

| 工作包 | 当前状态 | 必须提供的证据 |
|---|---|---|
| WP01 | AUTOMATED PASS / 人工听测 PENDING | 56 TS、7 Rust、7 Chromium；完整检查通过，Micro gzip 5381 B；reports/WP01 |
| WP02 | AUTOMATED PASS / 方位听测 PENDING | 60 TS、7 Rust、10 Chromium；真实 three/WebGL，equalpower/HRTF、解绑；reports/WP02 |
| WP03 | CLI/自动化子集 PASS / 品质复核 PENDING | 14 金样本参考解码；100 次 Loop；60 TS、10 Rust、13 Chromium；reports/WP03；true peak/带宽/听测未代签 |
| WP03A | 短自动检查 PASS / 长期测试由负责人进行 | 200 唯一资源、73TS/10Rust/17Chromium、24Firefox/WebKit功能对照；100次切换/10k触发/8–64Voice；1h已按要求停止，不作通过证据 |
| WP03B | 本地自动检查 PASS / 云端由负责人明确延后 | 19项检查、74TS/11Rust/22Chromium；8Firefox/WebKit音乐对照；273文件完整静态包/逐文件Hash+200-only；真实Cloudflare DEFERRED_BY_OWNER，音质/真机/全曲待手测 |
| WP04 | AUTOMATED PASS / 可视化接入继续 | 20项检查、77TS/17Rust/22Chromium；真实3录音Opus首次编码+缓存复用、全分支裁剪、稳定ID、取消/失败指针回滚；通用BankManager |
| WP05 | IN PROGRESS | 容器/动作/参数/Voice/Pause与正式可选Media |
| WP06 | AUTHORIZED / NOT STARTED | React/Tauri Studio、不写JSON完成导入至three播放 |

真机、人工听测和实际部署分别记录。用户暂不能验证基础工程，不推断为音质或兼容性批准；整个 M0 仍待负责人依据证据确认。
