# 领域词汇表（CONTEXT.md）

医数中枢（data-os）的领域词汇。架构评审与设计讨论以此为准：新概念先在此定名，再进代码；讨论中术语变得模糊时，当场修订此表。

## 外部运行（External Run）

控制面委托给**外部执行器**（SeaTunnel / DolphinScheduler / 质量规则执行器）的一次运行，及其 `SUBMITTING -> SUBMITTED -> RUNNING -> 终态` 的**提交、轮询、对账生命周期**。

- 采集运行与质量复检运行都是外部运行：两台曾经各自手写的状态机，由统一的外部运行生命周期模块（`controlplane/run/ExternalRunLifecycle`）拥有。
- 两侧行为差异是接口上的**显式声明**，不是隐性分叉。例如过期 `SUBMITTING` 的处置（`StaleSubmissionPolicy`）：
  - 采集侧转 `UNKNOWN` 走人工对账——外部写入（双重采集）不可重入，宁可疑；
  - 质量侧原地重投并退避——质量检查幂等（执行批次号即执行器主键），重投安全。
- 对账（reconciliation）：外部运行结果不确定（`UNKNOWN`）时，按运行编号向执行器求证或由人工确认缺席（`confirmAbsent`）的过程。

## 患者主索引（MPI）

跨源系统归一患者身份的独立域，由 `services/mpi-service` 独占持有（control-plane 不含 MPI 逻辑、不直连 MPI 数据；门户只经 nginx 调 MPI 服务）。方案见 `docs/mpi-g3-review-and-plan-20260819.md`。

- **源身份（Source Identity）**：单一来源系统中的一个患者登记（机构 + 源主键/卡号 + 标准化属性），自 Doris ods 层装载，按源键幂等去重。复合键 `机构|源系统|源主键` 的格式唯一属主是 `SourceIdentity` 值对象（SQL 投影与 Java 解析同源声明，两侧不得手工拼写 CONCAT/split）。
- **黄金人（Golden Person）**：一组被判定为同一自然人的源身份的归一主体（`mpi_person`）；Merge/Split 改变其成员构成，全程留痕可逆。
- **归并格子（Unite Grid）**：把两个源身份归入同一黄金人的四分支判定（无链接建人/一方收编/已同人幂等补投影/双方并人），单一属主为 `MpiPersonService`；链接与 Doris 投影回写只经格子发生。**并人赢家统一为 earlierOf（保留创建较早者，2026-09-02 决策）**——与入口（RULE/MANUAL）和发起方向无关的确定不变量，重放/审计不依赖参数顺序；操作者要显式指定存活者走 `MpiPersonController` 的 keep/drop 合并端点。两侧仍经 `UnitePlan` 显式声明的差异：建人属性来源与决策元数据。
- **候选对（Candidate Pair）**：候选召回阶段产出的待判定身份对，跨召回规则按 pair 去重。
- **候选召回（Blocking）**：用确定性键（机构+源主键、机构+卡号、姓名+性别）缩小候选集合的 SQL 阶段；只负责召回，判定交给规则层。
- **匹配引擎（Pair Scorer）**：判定候选对的算法层。三个实现（V1 确定性规则 `MpiRuleMatcher` / V2 Fellegi-Sunter 评分 `MpiScoreMatcher` / T5 混合 `MpiHybridMatcher`——守卫定 AUTO + 分数否决带）统一走 `PairScorer` seam——输入 `MatchPair`、产出三态 `Outcome`，生产编排与评测 harness 的适配只有一份。**决策权在 T5 混合引擎**（rule_version `v1+v2`，G15 经冻结评测严格占优 + dev 影子核验后切换）：合取守卫单独决定 AUTO（分数不守门），V2 分数低于 tVeto 的复核对直接 NO_MATCH（否决对 rule_id 带 `/V2-VETO`）；硬约束（人工否决/拆分）仍前置高于引擎。纯 V2 三态保留为对照证据行。
- **硬冲突（Hard Conflict）**：人工已判 NO_MATCH 或已 Split 的身份对再次成为候选时，规则层强制 NO_MATCH——人工否决高于任何规则与分数。
- **人工复核（Review）**：中间置信区间（如卡号复用）进入复核任务，由门户工作台确认同人/不同人/合并/拆分，决策全部落审计。

三态口径：AUTO_MATCH（自动并入黄金人）/ REVIEW（人工）/ NO_MATCH。错误合并的临床风险高于漏合并：弱标识（卡号/手机号/姓名）不得单独硬合并，年龄等漂移属性仅作展示证据、不进规则。

## 血缘锚点（Lineage Anchor）

资产与血缘的元数据由 OpenMetadata 单一持有，门户只读不直连：

- **资产（Asset）**：OM 摄取的结构元数据实体（`doris-dataos` 服务下的 Doris 表，全限定名四段 `服务.default.库.表`），覆盖 data-os 自有三库：电子处方 ODS（`ods_ep`）、质量验收库（`dataos_quality_acceptance`）、患者主索引库（`dataos_mpi`）；口径是「结构元数据已摄取」，不含数据采样。data-ops 遗留库与空审计库不纳入。
- **血缘（Lineage）**：OM 中的实体间产出边；方向口径为**上游=数据来源、下游=产出与消费**（Superset 摄取建立的「表→数据模型→仪表盘」属下游产出链）。
- **登记式血缘（Declared Lineage）**：非工具自动摄取、按声明清单（`mpi-declared-lineage.json`，含列映射与依据注释，进 Git 可评审）经 addLineage API 登记的血缘；口径如实标注来源（如 MPI 匹配链依据 mpi-service 装载语义）。
- **列级血缘（Column-level Lineage）**：边上的 `columnsLineage`（fromColumns→toColumn，全限定列名）；BFF 投影为短列名挂到血缘节点，门户在节点内平铺展示（上游方向镜像）。
- **认证审批（Certification）**：CERTIFIED 只能经人工审批流转（V11 `ai_certification_request`：PENDING→APPROVED/REJECTED；提交须 ASSESSED 态 + readiness gate=CANDIDATE）；SERVING 发布须存在已批准认证记录。
- **评测反馈（Evaluation Feedback / 数据飞轮）**：失败样本的 Learning Plane 记录（V12 `ai_evaluation_feedback`，锚定评测明细，处置 CREATED→CONSUMED/DISMISSED）；处置只改状态——新版本（recipe/语料调整）与重评均由人工触发，候选不自动上线。
- **质量测试面（Asset Quality Tests）**：资产详情的质量规则与最近结论；数据源是**控制面自有质量域**（规则注册表 `data_os.quality_rule_registry` + 运行表 `quality_rule_runs`），dataset 解析 = 表 fqn 的「库.表」段匹配 + 逻辑数据集配置映射（如 `asset-ep-prescription-edge`→edge 两表）。OM TestCase 同步延后（工具链死点见 G7 验收报告）。
- **摄取（Ingestion）**：一次性容器执行的幂等工作流（结构元数据 + Superset 仪表盘），连接配置保存在 OM 服务实体内（**更新连接必须走 PATCH——PUT 会静默忽略 connection 字段**），脚本与模板零口令入 Git。Doris 侧用专用只读账号 `dataos_om_ro`（三库 SELECT + compute group USAGE；业务账号 `dataos_quality_ro`/`dataos_mpi` 与元数据可见性分层）。
- **血缘 BFF（Lineage BFF）**：control-plane 的只读适配层（`/api/v1/assets/**`、`/api/v1/lineage/**`）；未配置 `data-os.openmetadata.base-url` 时整链不装配、端点 503——门户据此显示「待接入」而非静态样例。
- **服务身份（Service Identity）**：BFF/摄取访问 OM 的专用 Keycloak client（`dataos-om-ingest`，claim=ingestion-bot）；令牌现用现签，secret 只存部署机 0600 文件。

## 嵌入式分析（Embedded Analytics）

分析看板的呈现与授权链：

- **访客令牌（Guest Token）**：控制面 BFF 以服务账号向 Superset 签发的浏览器侧短时效凭证（Viewer 角色、限白名单仪表盘、空 RLS）；管理员凭据不出 BFF。
- **嵌入通道（Embed Channel）**：门户 nginx 专用监听端口（默认 18084）全量代理 Superset——SDK 以该 origin 拼接 `/embedded/{uuid}` 与 Superset 顶层路由，避免与门户 `/api`、静态命名空间冲突；浏览器全程 HTTP，不受网关自签证书影响。
- **嵌入白名单（Embed Allowlist）**：仪表盘级 `allowed_domains` 经 Referer 校验（非门户来源 403）；控制面另有仪表盘 id 白名单（白名单外 404）。
- **分析资产**：仪表盘/图表由 Superset 持有并同步进 OpenMetadata（`superset-dataos` 服务），口径与源表经「数据资产 · 血缘」追溯。

## 通知发件箱（Notification Outbox）

治理问题的事件通知先落 `governance_notifications` 表（发件箱），以幂等键去重入队；`NotificationOutboxRepository` 以数据库租约抢占外发（同租约防并发重复外发），外发通道（Webhook 等）与重试/放弃策略由通知模块持有。终态回写与租约释放同事务。

## 数据合同（Data Contract）

数据服务面（G13/P7/P8）面向 ToB 调用方的契约与变更通知语义：

- **合同事件（Contract Event）**：数据服务生命周期变更的不可变事实（`data_service_contract_event`，V15）：PUBLISHED / UPDATED / DEPRECATED / TEST。PUBLISHED 态定义的实际变更（PUT 更新，字段级 diff、结构化 JSON 比较）自增合同版本并产出 UPDATED 事件；DRAFT 自由修改不产事件；DEPRECATED 后合同封存拒改。
- **双通道分发**：webhook 推送（调用方订阅，`data_service_delivery` 发件箱——租约/退避/SKIPPED 留痕与治理通知同款语义；HMAC 签名头同形态，调用方一套验签实现可接两类通知）+ 调用方 API 轮询兜底（院内调用方未必有可达 webhook 端点）。
- **订阅（Subscription）**：调用方凭 X-API-Key 自助创建（归属 = 创建 Key），webhook secret 生成后只回显一次；TEST 事件供调用方全链路验证验签。
- **自助面（Self-service）**：data-api `/v1/me`（契约画像 + 配额用量）、`/v1/usage/calls`（本人调用史）、`/v1/contract-events`（按 eventId 幂等消费）——认证语义是 **Key 身份而非「服务在售」**：服务下线后 Key 仍在 registry（标 serviceStatus）且契约进 deprecatedServices，自助面是调用方获知下线的通道；执行面（query/export）仍只认 PUBLISHED。

## 质量引擎（Rule Engine）

以特定技术执行一条质量规则的引擎。质量执行器（quality-runner）按规则把运行路由给引擎：引擎负责命令构造、结果解析、失败样本读取与自身产物清理（dbt 引擎即 `DbtEngine`）；进程监督（超时击杀、取消终止、心跳续租）与执行代次围栏由执行器共享的监督器承担。第二个引擎（Great Expectations、医院自有质检服务等）到来时实现同一接口即可接入。

**失败证据形状（2026-09-02 裁决：维持聚合）**：失败规则证据消费 dbt `--store-failures` 失败表并按表形状投影——`unique`/`accepted_values` 聚合为（违规值, 次数），`not_null` 为行样本、`relationships` 为孤儿值单列。证据 JSON 不放行级业务数据；需要行级下钻时走查询面另做「取样本」能力，不回退整行样本。

## 运行模式（Runtime Mode）

门户的演示/真实呈现差异由运行模式模块（`prototype/src/data/runtimeMode.ts`）单一持有：构建期演示开关（`VITE_DATAOS_DEMO_MODE`）与后端报告的 DEMO 模式在此合一，页面消费语义谓词而不散布布尔分支。静态演示数据文件已随 FE7 退役，页面数据一律来自 API；演示开关只影响两处——壳横幅的「演示运行模式」标记、采集任务编辑器的演示（FakeSource）模板目录与保存守卫。生产路由表独立于演示数据（`data/routes.ts`）。

## 前置机边缘链路（Hospital Edge Relay）

院内隔离网段的数据经前置机（MiNiFi）采集后投递中心的对象中转桶，再由中心任务（SeaTunnel S3File 源）入仓到边缘增量表（Doris UNIQUE KEY(ID)，重放/重复投递天然幂等）。位点（增量游标）持久化在前置机本地（断电/重启不重不漏）；断网期间数据驻留前置机 FlowFile/content 仓库，恢复后自动补传。控制面以 `EP_EDGE_S3_TO_DORIS` 模板登记此类任务；中转桶凭据经凭据服务注入，落库配置只含 credentialRef。DELETE 不在增量链语义内——源侧删除需以数据修复动作双侧执行并留证。

## AI Ready Data（AI 就绪数据）

面向 AI Workload 的数据产品域，方案见 `docs/architecture/ai-ready-data.md`，实施节奏见 `docs/ai-ready-iteration-plan-20260826.md`。

- **AI Data Product**：针对明确 AI Workload（RAG / Agent / Training / Evaluation）构建、评估并认证的数据产品，一等域对象；生命周期 `DRAFT → CURATED → ASSESSED → CERTIFIED → SERVING → DEPRECATED`。类型含 RAGCorpus / TrainingDataset / AgentContextProduct / EvaluationDataset 等。
- **AI Ready**：非绝对状态，而是「Data Quality × Semantic Context × AI Consumability × Workload Fit × Governance × Evaluation」的组合判定；由 Workload Profile 决定要求、权重与阈值。
- **6C 模型**：Clean / Contextual / Consumable / Current / Correlated / Compliant 六个评估维度，评估结果按维度产出 0–1 分值并加权为 Overall。
- **Workload Profile**：一组 Requirement + 权重 + 阈值 + Policy 的声明（YAML，Git 管理）；首批 `medical-rag` / `medical-training`。词汇表唯一源是声明仓库 `profiles/` 目录——调用方（控制面、CLI、API）只做拼写归一并显式传值，未知 profile 由引擎 422 拒绝，不设静默缺省。
- **AI Ready Engine（ai-ready-service）**：执行读扫描—评估—诊断—修复建议—复评—认证的引擎；每项 Requirement 输出 PASS/WARN/FAIL/NOT_APPLICABLE。评估结果按产品/版本持久化并回写 OpenMetadata。
- **AI Dataset Recipe**：AI 数据集构建过程的声明式 Recipe（解析、去重、PII 检测、脱敏、语义分块、元数据富化）；Git 版本化、幂等可复现，输入 Trusted Data、输出 AI Data Product 版本。
- **Dataset Version**：AI 数据不可变版本（semver）；一个版本必须能回答 source 快照、Recipe、Git Commit、Operator 版本、嵌入模型、标签版本、质量分、评估分与评测结果；生产版本不可覆盖。
- **Certification Gate**：认证门——Overall < 0.70 FAIL、0.70–0.85 REVIEW、≥ 0.85 进入认证候选；Critical Requirement（脱敏失败、权限缺失、来源不可追溯、Train/Test 患者泄漏、Evidence 丢失、用途不允许）一票否决；自动检查 + 人工审批。
- **AI Data Flywheel**：AI 应用评测的失败样本反馈为 Recipe / Rule / Label 更新，产出 Dataset 新版本并重评，遵循 Production Plane / Learning Plane 分离——AI 输出不自动修改生产治理规则，变更须经评估与审核。
