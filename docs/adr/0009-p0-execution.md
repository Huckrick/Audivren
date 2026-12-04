# ADR 0009：P0执行器与可选Media组合

状态：已实施，工作包WP05已由负责人明确授权；新增字段服务V3.1既定P0语义。

正式Standard入口独立于Micro/M0。ProgramPlan进行无宿主边界校验；EventEngine负责逻辑实例、动作、容器、参数、Voice/暂停，BankManager只管理加载/所有权，ResourceManager管理PCM。Web实现原生节点；不创建第二套Studio播放引擎。

Schema增加显式switch容器（parameterId指向state/switch，branches覆盖其全部离散值）、Sound/Event的RTPC bindings（parameterId、target=gain/pitch/filter），以及Event gainDb/pitchSemitones可选默认0。UUID作者引用和数字IR分别生成，不借未定义扩展字段执行。Compiler遍历所有分支，映射引用；未知必要feature继续拒绝。

Random使用xorshift32，零种子归固定非零值。每个Random选择消耗选择/随机Gain/随机Pitch三次抽样（零范围仍消耗），加权排除零权重；noRepeat与Sequence按sound+emitter隔离，只有一个正权重允许重复。选择用临时PRNG/游标，post失败不提交选择状态。触发时冻结所有动作的分支/随机选择，播放中参数只更新绑定，不重抽素材。

Play后继续推进，Delay依实例音频时钟串行推进，Layer同atSec。Stop取消后续动作，Ended/Failed/Cancelled不可复活。每组启动前验证容量/资源，失败回滚已启动节点并保留真实物理引用。逻辑默认32Voice、物理尾音留有界额度；仅严格更高优先级可偷声，候选最低优先级/最早创建，整实例停止避免残留Layer。无法在物理上限内交接时明确拒绝。

Pause保存Delay剩余量、每逻辑Voice的速率积分offset/Loop位置；停止旧一次性BufferSource并保留逻辑资源引用。Resume分配新物理ID，旧ended通知不结束新Voice；暂停后的恢复受物理容量约束。动态Pitch+Loop等无法保证的组合明确拒绝，不返回伪成功。

RTPC覆盖Instance>Emitter>Global>Default，Switch为Instance>Emitter>Default，State仅Global。分段线性clamp，拒NaN，约30Hz控制求值，native平滑且不重建节点。绑定Filter每条Voice路径最多一个来源；数值范围/冲突构建校验。Gain逐层dB加总，Bus/UserGain仍独立一次应用。

Media保持独立可选入口，使用WP03B的实际WebMediaBackend。正式组合需要Core可取消准备租约/共享句柄、Media状态通知与逻辑实例拥有权；Bank卸载等真实stop完成再减持，不把准备/播放Promise当已出声。初版Media仅普通单曲/单Play事件，复杂Media容器/精密seek/gapless明确不支持；不静默全曲AudioBuffer。

实施顺序：契约+Rust校验/Compiler → Core选择/参数/动作/Voice → Standard Web组合与真实浏览器 → 可选滤波/空间/Media组合 → 生成一致性/失败回滚/体积与文档，再提交并进入WP06。必要体积门禁按实际入口测量，超标不默默改预算。

预算实测与负责人决定：Standard初稿18,413B gzip，比原16,384B目标多2,029B。负责人明确回复“允许临时预算，继续WP06”，故config/runtime-budgets.json仅为到WP06的工程验收采用Standard20KiB、含空间/adapter合计25KiB；原16/21KiB发布目标保留并报告差距。Micro/空间增量/adapter上限不变，Media独立，不代签发布。

实现的P0变速采用分段常数，最终合成pitch范围为±48半音（rate1/16–16），超界拒绝而非clamp；增益各层相加，后端仅限制派生总量为有限且可表示范围[-2400,720]dB。普通素材不会因叠加被反复应用Bus/UserGain。精密/不可靠组合继续明确拒绝。
