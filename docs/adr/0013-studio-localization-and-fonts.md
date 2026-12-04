# ADR 0013 · Studio 界面语言与内嵌字体

2026-12-04，按负责人要求为 Studio 增加八种界面语言并内嵌 MiSans。葡萄牙语采用巴西惯例，西班牙语采用通用措辞，繁体中文采用台湾术语。语言是本机偏好，使用 BCP 47 标记，兼容旧的 `zh` 和 `en` 设置。工程数据、事件标识、Runtime 契约和生成 SDK 保持原样。技术诊断保留原始内容便于排查。

采用小米官网的 MiSans、MiSans TC 4.009 和 MiSans Latin 4.007 原始 WOFF2（Regular、Semibold）。[官方 FAQ](https://hyperos.mi.com/font/zh/faq/)允许内嵌并要求明确披露。按[官方协议](https://hyperos.mi.com/font/en/download/)随 Studio 保留版权和协议，不改造、子集化或单独发布字体。官方包和文件的 SHA-256、字节数及成员路径见 [字体锁定清单](../../apps/studio-ui/fonts/sources.json)。源码仓库存锁定清单、原版权与协议，构建从官方源提取或复用已验证的本地缓存，应用运行时不联网取字体。该资产遵循 `LicenseRef-MiSans`，无传递依赖。

字形实测：MiSans Latin 支持英语、葡萄牙语、西班牙语和俄语字母。和 SoundBot 一样，日语与简体中文优先使用通用 MiSans，繁体中文优先使用 MiSans TC。通用 MiSans 覆盖当前日语文案的所有假名与汉字。蒙纳确认 MiSans Global 另有专用日、韩字库，小米公开下载清单目前未列出这两款。三个已授权的下载包中，静态及可变版本均无韩文音节或字母。韩语的拉丁字符使用 MiSans，谚文交由系统字形显示。SDK、Runtime、静态游戏模板与字体资源隔离。许可证原文见 [MiSans-License.pdf](../../apps/studio-ui/fonts/MiSans-License.pdf)。[蒙纳设计案例](https://cn.monotype-asia.com/resources/article/misans-xiaomi-unified-multiscript-typeface)
