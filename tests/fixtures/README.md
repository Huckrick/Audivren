# WP00 fixture

project.valid / manifest.valid / bank.valid 为完整结构元数据，涵盖 resident、on-demand、media、共享 Bank、RTPC、主 Bus 与 registry tombstone。无真实音频文件；元数据中的 MIME、Hash、大小不构成实测或素材分发承诺。

cases.json 对共享正常/异常样本标明类型、预期错误码和结构/语义层。AJV 覆盖结构层，Rust 读取同一份样本并补充引用/图/参数/版本与生成模型一致性校验；额外 Rust 场景覆盖容器、超深图和 Bank 上下文。fixture 随契约变更更新，不能修改期望掩盖实现失败。
