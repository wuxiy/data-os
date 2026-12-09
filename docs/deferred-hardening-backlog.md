# 下一阶段备忘（深度测试 / 安全 / 生产加固）

## 2026-12-09 mpi-service 镜像纳入 CI 扫描 · 已完成

- **起因**：用户指示「mpi-service 增加 CI」。12-05 起 mpi-service 在 CI 里只有 `mvn test` 一个作业，镜像本身不构建、不扫描；12-04 条目记的「mpi-service 的依赖层仍无人扫描」自此不再成立。这是单项指示，不等于启动 H5 批次。
- **改动**：`.github/workflows/ci.yml` 的 `mpi-service` 作业扩成与 control-plane 作业同构的五段——测试 → 打包（`-DskipTests package`）→ 镜像构建（`data-os-mpi-service:ci`，上下文 `services/mpi-service`）→ Trivy 门禁（与另两个镜像同一提交钉，`exit-code 1`、`ignore-unfixed`、`os,library`、`CRITICAL,HIGH`）→ SBOM（CycloneDX，产物名 `sbom-mpi-service`）；超时 15 → 20 分钟（control-plane 作业连同同样的扫描约 2 分 20 秒）。
- **本机验证（到镜像为止）**：按 CI 同样的命令打包成功，产物名与 Dockerfile 复制的路径一致；`docker build` 构建成功，镜像仍以 `dataos` 运行、入口与健康检查不变；工作流 YAML 解析通过，新作业与 control-plane 作业逐步同构（扫描、SBOM、上传三步的 action 版本与参数完全一致）。
- **本机没能验证的部分**：Trivy 与 SBOM 两步。拉取与 CI 同版本的 Trivy（v0.70.0）在 Docker Hub 与 ghcr.io 上都在同一层中途断开（`unexpected EOF`），本机也没有 syft；这两步只有 CI 跑过。
- **CI 首跑**：[运行 48338475605](https://github.com/wuxiy/data-os/actions/runs/48338475605)（`af723e2`）九作业全绿（依赖差异检查按配置只对 PR 生效）；`mpi-service tests and image build` 用时约 1 分 17 秒，九步全过。Trivy v0.70.0 对 `os,library` 的结果：alpine 3.24.4 系统层 0 项、`app/app.jar` 依赖层 0 项（CRITICAL/HIGH，忽略无修复版本）——mpi 镜像依赖层的首次扫描是干净的。SBOM 产物 `sbom-mpi-service` 已上传（约 120 KB）。

## 2026-12-05 智能体指令文本审计 + 盲法消融 · 已完成

- **做法**：盘点仓库里面向智能体的文本 → 能强制执行的规则转成脚本、检查、测试与 CI → 运行前预登记精简规则（SHA-256 `de51901e…`）→ 18 次隔离运行 → 按预登记规则删减。评分卡、泄露审计与预登记原文见 [docs/validation/agent-text-ablation-20261205.md](validation/agent-text-ablation-20261205.md)。
- **结论**：三个单元都未过「中位数高出 2 分」的门槛——完整的当前指令（A）对领域条件（B）为 −1.62，前端领域文档对最简根 +1.75，后端领域文档 +0.25。A 条件 6 次运行没有一次打开 `CONTEXT.md` 或 `docs/agents/*`；后端 9 次运行的自动化结果完全相同。事后对照显示前端单元的判定不稳健（只做标签重评时 +4.50、全部修正时 +0.75），后端两个单元在四种口径下都不过线；这个规模只能排除约 5 分以上的收益。
- **落地**：`AGENTS.md` 4,562 → 1,038 B；`docs/agents/` 三份（14,963 B）删除；`DESIGN.md` 23,742 → 6,941 B，§1–§14 与被取代的 §17 视觉条款进 `docs/design/archive/`（下节候选 ② 销账），仍有效的业务语义并入 §16；`CONTEXT.md` 保留为词汇表，根文件不再要求先读。指向「AGENTS.md「命令」」的文档改指 `scripts/verify.sh`。
- **机制承接**：`scripts/verify.sh`（7 目标 13 检查，自行解析 JDK 21）与契约测试 `scripts/tests/verify-script-test.sh`；`prototype/qa/agent-invariants.mjs`（coss 快照、退役三态机零引用、`listColumnHelper`、`Select` 的 `items` 与 null 处理、`FieldError` children、`no-underline`、QueryClient 默认）；`ArchitectureBoundaryTest`（8 条）与 quality-runner `test_architecture_boundaries.py`；「H2 近似而非 PostgreSQL」移到 `application-test.yml` 数据源处；CI 新增 mpi-service / ai-ready-service / data-api 三个测试作业与两个检查步骤——12-04 记的「三个服务没有 CI 作业」自此不再成立。
- **验证**：control-plane 352、mpi-service 63、quality-runner 54、ai-ready-service 74、data-api 59 全绿；门户全链（类型检查、30 文件/125 项、三把 qa 锁、生产构建、体积预算 220.0/489.4/29.7 KB）与 platformctl 契约、verify 脚本契约通过。三个新 CI 作业与两个新检查步骤已在推送后首跑通过（[运行 47458037966](https://github.com/wuxiy/data-os/actions/runs/47458037966)，九作业全绿）。`agent-invariants` 的新增检查做过变异实测（去掉一处 `?? ''` 即报错；`tsc` 不拦自闭合的 `<FieldError />`，故该检查不冗余）。
- **实验里的副作用值得记账**：3 次运行把 `tasks/todo.md` 当成活的工作日志写入本次改动的计划/复盘，其中一次整文件覆盖（删 1,114 行）。这发生在一次性导出的仓库里，没有波及本仓库，但说明根目录那四件 2026-08 的 Kiro 历史日志对智能体是陷阱；根 README 已把 `tasks/` 标为历史记录，`.gitignore` 的 `node_modules/` 改为匹配任意层级（有执行模型在仓库根直接跑测试）。
- **裁决（同日，用户指示「提交 / 移除 / 不保留」）**：
  - ① 四件 Kiro 历史日志（`tasks/todo.md`、`tasks/lessons.md`、`notes.md`、`task_plan.md`，约 172 KB，2026-08 的计划与笔记）自仓库移除——不被任何现行约定引用，实验里被当成活日志写入；历史提交里仍可取回，根 README 文档地图的 `tasks/` 条目一并删除。
  - ② 不保留前端领域文档：`frontend.md` 维持删除。实验装置里那份 4.5 KB 的精简稿草稿（去掉已机制化与复述代码的语句）不入库；鉴于前端单元的判定在噪声之内，日后若想恢复，应以它为候选单独做一次对照。

## 2026-12-04 main CI 红：镜像系统层新增 9 个 HIGH · 已修

- **现象**：推送 `05aa7d1`（纯文档加一行脚本注释）后 CI 运行 [47365139096](https://github.com/wuxiy/data-os/actions/runs/47365139096) 失败——「control-plane tests and image build」作业的 Trivy 步骤报 9 个 HIGH（CRITICAL 0）；测试、platformctl 契约、打包、镜像构建四步均过，其余作业全绿。11-26 的上一次运行（`c850cd1`）仍是绿的，属于这几天新发布的系统层通告。
- **根因**：`services/control-plane/Dockerfile` 直接用 `eclipse-temurin:21-jre-alpine`，只有 `apk add wget`、没有系统包升级层；基础层 alpine 3.24.4 自带 busybox 1.37.0-r31、openssl 3.5.9-r1。9 项全部有修复版本：busybox / busybox-binsh / ssl_client 的 CVE-2026-140044（修复于 1.37.0-r32）；libcrypto3 / libssl3 / openssl 的 CVE-2026-107494（3.5.10-r0）与 CVE-2026-124709（3.5.9-r2）。`services/mpi-service` 的 Dockerfile 写法相同、同样暴露，但没有 CI 作业，从不被扫描。
- **修复**（用户裁决：两个镜像都修）：两个 Dockerfile 在 `apk add` 前各加 `apk upgrade --no-cache`，与 quality-runner 11-16 的 `apt-get upgrade` 层同一做法——基础 tag 只跟随 Alpine 大版本，补丁级修复靠 apk 拿到。构建时系统包随 Alpine 仓库浮动升级，是已知取舍（基础 tag 本来就是浮动的）。
- **验证**：本机用与 CI 同版本的 trivy（v0.70.0）只扫系统层（`--vuln-type os`，严重度与 `--ignore-unfixed` 同 CI）——修复前两个镜像各 9 个 HIGH，用仓库里的 Dockerfile 重建后各 0；镜像用户（dataos）、入口、健康检查不变，容器内 `wget`、`java -version` 正常。**本机没有扫依赖层**：trivy 的 Java 库约 964 MB，本机网络下不动。control-plane 的依赖层由 CI 覆盖；mpi-service 的依赖层仍无人扫描（既有 H5/T3 条目，未变）。
- **环境留痕**：为做对照，本机 `eclipse-temurin:21-jre-alpine` 标签被拉到了当前上游版本（alpine 3.24.4）。

## 2026-12-04 AGENTS.md 渐进式披露再审计 · 已完成（余两项候选）

- **已完成**：对 08-18 `dbd9113` 的渐进式结构做再审计，四个矛盾/缺口经用户裁决均取推荐项并落盘：① 演示开关口径按代码事实调和——`VITE_DATAOS_DEMO_MODE` 只影响壳横幅的演示标记与采集任务编辑器的 FakeSource 演示模板，静态演示数据已随 FE7 退役（`frontend.md`、`CONTEXT.md`「运行模式」、`prototype/README.md`、`mock-production-readiness.md` 统一）；② 测试命令以根 `AGENTS.md`「命令」为唯一来源（`services.md`、`frontend.md` 的重复链删除，`mock-production-readiness.md` 里不带 JDK 21 的 `mvn` 命令改为指向根命令，生产 README 打包命令补 JDK 21 前置）；③ DESIGN.md 正文不动，现行条款（§15–§18）与归档范围（§1–§14）写明在 `frontend.md` 入口；④ 根命令清单补 platformctl 契约脚本，并注明 mpi-service / ai-ready-service / data-api 无 CI 作业。顺带纠正 `services.md` 租约键名（`stale-run-seconds` → `QUALITY_RUNNER_STALE_RUN_SECONDS`），`services.md` 补 AI Ready 引擎与数据 API 网关两节的文档指针，`frontend.md` 与 `browser-smoke.mjs` 头部用法块补 `--base` / `--settle` / `--flows`（脚本侧仅注释 3 行，行为不变）。
- **验证**：根命令段的最终命令行从仓库根目录实跑——control-plane 344、mpi-service 63、data-api 59、platformctl 契约 PASS、门户全链（30 文件/125 项、双 qa、build、体积预算 220.0/489.4/29.7 KB）全绿；quality-runner 与 ai-ready-service 两条在本机以 127 失败，原因见下。`browser-smoke.mjs` 改后对 mock 实跑三种调用形式全过：默认 `--serve` 87 次路由检查 + 壳交互 5 + 窄屏断点 6（与 11-26 基线一致）、显式 `--base --routes --settle` 6 次路由检查、`--serve --flows fe2,fe5` 业务流各 5 项断言；跑完 `dist` 恢复为默认构建并与跑前逐字节一致。
- **本机环境问题（非仓库缺陷，未处置）**：`services/quality-runner/.venv` 由 Homebrew python@3.13（3.13.12）创建，该解释器已被移除（`/usr/local/opt` 现仅 python@3.12 / python@3.14），`.venv/bin/python3.13` 悬空；ai-ready-service 共用该 venv，两服务测试命令在本机均不可用。HEAD 上两套测试在 /tmp 的 3.12 临时环境实测通过（53 / 74）。重建配方（等价形式已在 /tmp 用 uv 实测，原地重建未执行，待用户确认）：`cd services/quality-runner && rm -rf .venv && python3.12 -m venv .venv && uv pip install --python .venv/bin/python pytest==8.3.4 pytest-asyncio==0.25.3 PyYAML==6.0.2 SQLAlchemy==2.0.37 PyMySQL==1.1.1 boto3==1.36.20 httpx==0.28.1 pyjwt==2.14.0 cryptography==43.0.3 fastapi==0.141.1`。注意两点：`cryptography` 须钉 43.0.3（51.0.1 无 Intel macOS wheel，源码构建依赖 crates 镜像可达）；旧 venv 另含 dbt 栈（dbt-core 1.12.5 等），如需本地跑 dbt 要另装。
- **候选（不排期）**：
  - ① `runtimeMode.ts` 四个零消费者导出（`showStaticSamples`、`demoSnapshotAsOf`、`demoFlowSnapshotLabel`、`timestampPlaceholder`）与头注里的「静态演示记录」口径已无对应实现，可随下次前端改动清理。
  - ② DESIGN.md §1–§14 历史章节是否迁到归档目录——**已于 2026-12-05 完成归档拆分**（见该日条目）。

## 2026-11-26 dev 环境部署 coss ui 改造轮 · 已完成

- **开发环境门户已更新为 coss ui 改造版**（`f8284f0` 静态包替换，56 文件 `64250eaf…`；镜像/容器/`.env` 不动，服务端仍为 `0.3.0-main-20261117`），回滚目录 `/root/data-os-dev-rollback-20261126-coss`；记录见 [dev 部署台账](validation/dev-deploy-20261126-coss.md)。三处 hash 一致；dev 真实 ID 矩阵 95 项断言过（唯一失败项为下述存量缺 h1）；`qa/bundle-budget` 与部署守卫全过。
- **磁盘挂账销账**：远端磁盘已从 11-17 记录的 95%（4.4G free）降至 4%（200G 盘用 7G），镜像清理已执行，该项不再挂账。
- **dev 矩阵口径沉淀**：路由清单里的固定深链 ID 是 mock 专用，对真实环境须替换为真实 ID（本轮用 `g2g5-DS全链` 等）；dev 全部 10 源无活连接，explorer 落「连接不可用」空态——即 11-25 候选 ⑦ 的缺 h1 两页之一，在 dev 上对所有源可见；动态质量规则在 dev 为 0 条，规则编辑深链在 dev 无对应物。`browser-smoke` 新增 `--settle <ms>`（默认 600ms 不变）供跨网络对真实环境放宽落定等待。

## 2026-11-25 门户改造为 coss ui · 三项裁决落地 · 状态更新

用户对收口时列出的三项待裁决事项指示「完成这三项」。均已落地、各自独立提交并推送；分支 `feat/portal-coss-ui`（32 个提交）**已推送到 `origin`，并按用户指示合并到 `main`**（合并提交，不快进）。明细见 gate 记录 §11。

- **已关闭的待裁决项与候选**：
  - 执行器名直出（下节 ⑧）已修 `5b3b375`：`DBT` 与 `HTTP` 映射为同一业务称谓，未登记的取值不再原样显示；2 例测试。
  - 主从列表的选中项（11-24 待裁决第一条）已改用 coss `SidebarMenuButton`（`9546c04`）：实测 8 处，不是此前记的 10 处；四个页面测试改用 `renderWithSidebar`，断言未改。
  - 窄屏断点（11-24 待裁决第二条）已定（`766753d`）：接受 coss 的 **800px** 分界（此前记的 768 不准确）。29 条路由在 800 / 900 / 1023 实测无溢出、无裁切；路由矩阵增加 800px 一档（87 项），新增「窄屏断点」6 项断言。
  - 体积（11-24 候选 ①）已处理（`f99bd38`）：首屏闭包 JS 288 → 220 KB（`main` 205）；落在总览页的实际首屏 302 → 272 KB。**全部 JS 合计 480.8 → 489.4 KB，略增**——拆分更细后 gzip 效率变差，按首屏优先取舍；合计本身是 coss 组件的功能成本（Base UI 32 → 116 KB）。新增预算锁 `qa/bundle-budget.mjs`（首屏闭包 235 / 全部 520 / CSS 34 KB）。
- **评估后不做的**：CSS 里的深色模式规则（84 条，gzip 后约 2 KB）——去掉需要在构建管线里加自定义 PostCSS 插件，收益不到首屏的 1%。
- **仍开着的**：下节候选 ②③④⑤⑥⑦；11-24 的候选 ③ 已按实测更正（见下节）。
- **流程改动已闭环（2026-11-25 文档同步收口）**：CI 门户作业的 `node qa/bundle-budget.mjs` 硬门（cc2a444）已补进 `AGENTS.md` 本地验收命令链，本地与 CI 一致（更新后的全链实测通过：首屏 220.0 / 合计 489.4 / CSS 29.7 KB）。

## 2026-11-25 门户改造为 coss ui · 收口补记 · 状态更新

- **分支 `feat/portal-coss-ui` 当时共 26 个提交（截至代码提交 `7dd9fb6` 为 25 个，另加文档更新），本地未推送**（其后已推送，见上节）。在 11-24 的 20 个之上补了四笔代码提交：
  - `00a0246` 修复两处改造引入的缺陷：平台运维页在控制面不可达时整页崩溃（迁移脚本把 `useDiscardGuard` 提到了提前返回之后，React #300）、面包屑 `<li>` 套 `<li>`。新增 `qa/api-down-smoke.mjs` 锁定「接口不可达」路径（29 路由，自行构建、不需要 mock），路由清单抽到 `qa/routes.mjs` 与 `browser-smoke` 共用。
  - `7e57707` 导入块整理（合并同模块重复导入、分组排序），无行为变化。
  - `c87e633` 侧栏边缘热区的英文悬停提示改为中文（coss `SidebarRail` 自带 `title="Toggle Sidebar"`，在调用点覆盖）并加 1 例测试。
  - `7dd9fb6` `browser-smoke` 的通过行列出壳交互与各业务流实际执行的断言数（此前业务流通过时不输出任何内容，`--flows` 写错也显示通过）；只改输出。
- **最终状态**：30 文件 / 123 例、双 QA、接口不可达 29 路由、58 项路由检查、壳交互 5 项与业务流 25 项断言、深色偏好模拟、快照校验全部在 `7dd9fb6` 上通过；`npm audit` 6 条与 `main` 相同；新增生产依赖 2 个均为 MIT。
- **新增延后候选**（接 11-24 的 ①–⑥）：
  - ⑦ 控制面不可达时，采集任务详情与数据源浏览两页的不可用状态没有 h1（3 条路由；`main` 上同样是提前返回 `EmptyState`、先于页头）。`api-down-smoke` 目前只断言主工作区非空；要拦这项得先定口径——不可用状态是否一律保留页头。
  - ⑧ **质量执行器名直出的潜在缺口（涉及「不暴露引擎名」红线，存量）——已修 `5b3b375`，见上节**：后端把 `DBT` 当作合法的 `DATAOS_QUALITY_EXECUTOR` 取值（`HttpQualityRuleExecutor`、`RuntimeConfigurationValidator` 均接受），门户 `src/data/domain.ts` 的 `executorLabel` 却只映射 `HTTP` / `DEMO`，其余原样显示。dev 与生产模板默认 `HTTP`（显示「质量执行器（在线）」）；运维若配成 `DBT`，业务用户会在「数据质量」页看到引擎名。mock 给的正是 `DBT`。建议补 `DBT` 映射并加测试（一行级改动），属业务称谓改动，未放进改造分支。
- **验证口径补充**：接口正常（mock）与接口不可达是两条路径，重构后都要跑；用脚本搬动过 hook 位置之后，`api-down-smoke` 是必跑项。

## 2026-11-24 门户改造为 coss ui · 状态更新

- **改造完成，分支 `feat/portal-coss-ui` 当时 20 个提交（后续提交见上节），本地未推送**（推送等用户明示）：有 coss 对应物的组件全部直接改用 coss 组件，手写组件层与旧快照已删。30 文件 / 122 例、双 QA、58 项路由检查、fe2–fe6 业务流、深色偏好模拟全过。记录见 [docs/validation/portal-coss-ui-20261123.md](validation/portal-coss-ui-20261123.md)。
- **待用户裁决（不自行排期）**：
  - 主从列表的选中项按钮（10 处）保留为自定义按钮——改用 coss `SidebarMenuButton` 需要每个页面测试包一层 `SidebarProvider`，且它们是内容区选择列表而非侧栏导航。
  - 窄屏侧栏断点由 lg（1024px）变为 md（768px），跟随 coss Sidebar 约定。
- **新增延后候选**：
  - ① 体积：JS gzip 合计 331 KB → 490 KB（首屏入口块约 296 KB），CSS gzip 15.3 KB → 30.2 KB。来源是 Base UI 浮层族与 coss 组件的状态类字符串。**11-25 已处理首屏部分，见上节**；合计不降，属于功能成本。
  - ② 开发工具链 6 条审计告警（`vitest`、`@vitest/mocker`、`vite`、`nanoid`、`source-map-js`、`undici`，2 moderate、4 high）：`main` 上同样存在，本次新增依赖无告警；`npm audit fix` 可修但会改动工具链版本，需单独一轮带全量验证。
  - ③ coss 源码里的英文辅助文本：不改 coss 源码，待上游或等有中文化方案。**11-25 更正（实测）**：仍会到达读屏的只有 Toast 视口 `aria-label="Notifications"` 与窄屏侧栏抽屉的读屏标题/说明；原先记的分页「More pages」在 `aria-hidden` 子树内、并不外露；肉眼可见的侧栏热区英文悬停提示已修（`c87e633`）。
  - ④ 采集任务行菜单里的「归档」直接执行、没有后果确认（改造前即如此，与其它归档/删除动作不一致）。
  - ⑤ 5 个页面各自定义了同构的 `Fact`（label / value）组件，可合并到 `components/app`。
  - ⑥ 源表芯片与版本切换芯片的 `title` 提示仍是原生属性（逐项包 Tooltip 的成本高于收益）。
- **验证口径补充**：业务流必须在全新 mock 上跑（控制面有状态），脚本化时用 `set -o pipefail`；`npm audit` 需指定官方源（项目配置的 npmmirror 不实现 audit 端点）。

## 2026-11-18 门户全站极简重设计 · 状态更新

- 本地完成门户视觉统一及导航、严重度和键盘交互修正；类型检查、113 项前端测试、两项 QA、生产构建、29 路由双桌面宽度检查及 FE2–FE6 合成流程通过。真实接口不可用态和显式演示模式已分开检查；院内真实业务链未验收。
- 下方跨机构质量证据 P1 风险状态不变：仍为静态发现，未复现、未修复；本轮未启动 H 系列生产化批次。
- 提交前复核发现质量页异步结果与错误提示的竞态，已在门户内修复并增加回归用例；不改变上述跨机构证据风险的状态。

## 2026-11-17 门户设计审查 · 待核实的跨机构质量证据风险

- **优先核查（P1，未修复）**：资产质量读模型按规则编号查询最近终态运行时未限定 `tenant_id` / `institution_id`；资产质量接口和交付证据复用该结果。同一规则跨机构运行时可能混入其他机构结论，进而影响资产展示或交付判断。依据 `QualityAssetController`、`QualityAssetTestsService`、`QualityRunRepository.findLastTerminalRun` 与 `DeliveryEvidenceCollector.asset` 静态审查；尚未执行跨机构复现，不能断言线上已发生泄露。规则注册表本身为共享结构，不能直接假设其有租户列。
- 建议在多机构使用前，以两个租户/机构的同规则相反结果构造隔离测试，贯通请求作用域与交付对象作用域后修复并回归；本轮仅登记，未启动新的生产加固批次。
- **浏览器验收脚本覆盖待增强**：默认不执行 FE2–FE6 流程，对页面身份和资源失败的断言较宽；本轮显式执行 `--flows all`，并另以浏览器核查关键状态及焦点。后续可增强脚本断言，不自行排入生产加固批次。

## 2026-11-17 dev 环境全量上线 main 新栈 · 已完成

- **开发环境已部署 `48a341d` 全量版本**（镜像 tag `0.3.0-main-20261117`：Boot 4 全部 Java 服务 + PyJWT 2.14 + 新栈门户），回滚目录 `/root/data-os-dev-rollback-20261117-main`；验证与冒烟记录见 [dev 部署台账](validation/dev-deploy-20261117-main.md)。真实采集 run 写路径通过（SeaTunnel SUCCEEDED）。**磁盘 95%（4.4G free，18.9GB 可回收镜像层）**：旧 tag 保留作回滚面，是否清理待用户明示。**已于 2026-11-26 确认清理完毕**（磁盘降至 4%），挂账销账。生产发布未启动。

## 2026-11-17 mpi-service 同步升 Boot 4 · 已收口

- **mpi-service 升 Spring Boot 3.4.5→4.0.9**（提交 `9d329d2`，CI 全绿）：与 control-plane 对齐（webmvc 7.0.10、Jackson 主线 3.1.7 + 传递 2.21.7、Flyway 11.14.1）；迁移面 = Jackson 包名（主/测试）、`TestRestTemplate` 迁 `spring-boot-resttestclient` 新包 + 显式 `@AutoConfigureTestRestTemplate`（Boot 4 不再随 RANDOM_PORT 隐式注入，其自动配置还需 `spring-boot-restclient`）、补 `spring-boot-flyway` 模块。63 测试全绿（0 失败 0 错误）。
- **实抓迁移坑（Spring Framework 7 语义变更）**：`JdbcTemplate.applyStatementSettings` 的 maxRows 判断由 v6「>0 才应用」改为「≠-1 即应用」，`DorisAccessConfiguration` 显式 `setMaxRows(0)`（旧写法"不限制"）被字面下发给 Statement——H2 按 0 行上限执行，Doris 侧查询全空（装载/召回/COUNT 均零行，表象为 19 个"expected N but was 0"失败）。修复：`setMaxRows(-1)`（v7 的"不限制"）。任何在 Boot 4 上显式 setMaxRows(0) 的存量代码都会踩同坑。

## 2026-11-16 存量镜像 CVE 清零 · 已收口

- **main CI 全绿恢复**（run 43896706670，提交 `a217b6e`）：两个自 2026-11-04 起持续失败的 Trivy job 已清零。修复内容：control-plane 升 Spring Boot 3.5.14→4.0.9（spring-webmvc CVE-2026-47884/47890 仅 7.0.9+ 修复），产物内 Jackson 迁到 3.1.7 + 传递携带的 2.21.7（均高于全部 5 项 CVE 修复地板），Flyway 10.20.1→11.20.3，Boot 4 模块化补 `spring-boot-restclient`/`spring-boot-flyway`/`spring-boot-webmvc-test` 三个模块；quality-runner 镜像加 `apt-get upgrade` 层（apt/pcre2/openssl/zlib 四项 deb CVE）+ PyJWT 2.13.0→2.14.0（CRITICAL 认证绕过族，data-api/ai-ready 同步升钉版）。
- 验证：control-plane 344 测试、quality-runner 53、ai-ready 74、data-api 59、platformctl 契约脚本全绿；远端 CI 五个 job 全部 success。
- 后续注意：Boot 4 已是当前主线（Jackson 3 为主、2.21.7 由 flyway 传递），新代码用 `tools.jackson` 包名；mpi-service 仍是 Boot 3.x（不在 CI 扫描面，未动），若后续升级需重复本次的模块化三件套步骤。

## 2026-11-16 前端技术栈迁移 FE0–FE7 全部收官 · 状态更新

- **FE7 终局收口已完成**（本地，未推送）：antd/dayjs 移出生产依赖（audit 0 漏洞），旧页面/旧主题/legacy 渲染器全删，全站路由懒加载（入口 277KB）；93 项测试（原 45 零修改）、双 QA、29 路由×2 宽度矩阵 + 1920/reduced-motion、FE2–FE6 业务流全绿。
- 制品与回滚：三类构建包 SHA-256、272 项依赖/许可证清单、持久回滚包 `docs/validation/frontend-artifacts-20261116/portal-dist-rollback-64aa39b.zip`（64aa39b 重建哈希与 FE0 基线一致）；本地静态目录新→旧→新切换演练通过。开发环境发布操作单见 [FE7 验收文档](validation/gate-frontend-fe7-20261116.md)，**推送与远端发布待用户明示**。
- 旧 `hooks/useApiResource` 等与 18 项测试作为兼容 seam 保留（迁移计划 §3.2）；清理需连测试一起退役，属后续独立事项，不自行排期。

## 2026-11-16 Continew 风格审核原型 · 状态更新

- **原型已批准、实施计划待审核**：用户已批准原型 v0.2，设计源码/截图的 SHA-256 已冻结在 `APPROVED-BASELINE.json`。全站新技术栈迁移计划见 [FE0–FE7 实施计划](frontend-stack-migration-plan-20261116.md)，建议 40–58 人日；本轮未安装依赖、未启动 FE0、未修改业务代码或部署。
- 计划明确 17 现有入口 + 10 新工作页、现有 45 用例零修改、Query 副作用/会话隔离、容器分工、持久静态回滚和 dev/prod 代理差异。CI 缺 Vitest 的补齐仅属于前端迁移验收，不启动 H5；生产编排缺口仍归既有 H4 边界，不在本轮排期。

- **交互容器修订**：已盘点 24 个 antd Drawer 与 2 个自绘覆盖层，逐项记录 Sheet / Dialog / AlertDialog / 独立页 / 内联建议；另列 6 类行内确认及 MPI 拆分确认建议。清单位于 `docs/design/continew-review-20261116/OVERLAY-AUDIT.md`，未表述为正式门户已全量转换。
- 原型 v0.2 已落实来源登记/任务复制 Dialog、规则删除 AlertDialog、独立采集任务页、详情抽屉退出保护及轻量 Popover。57 项回归 + 17 项容器专项通过，离线版无 HTTP 请求或运行异常；未新增生产加固、深度测试或 H4/H5 排期。

- 用户指定 React 19 + TypeScript + Vite + shadcn/ui + Tailwind 4 + TanStack 为下一轮前端目标栈，并确认先审核总览、数据接入、数据质量、数据资产四页。独立原型位于 `docs/design/continew-review-20261116/`，目前为**设计待审核**，正式门户依赖和业务代码未迁移。
- 本地合成原型的 57 项布局/状态/交互检查通过，涵盖 1280/1440 桌面及 1920 补验；不代表真实后端、权限、院内业务链或技术栈迁移已经验收。
- 本轮无新增深度测试、安全扫描或生产加固排期，H4/H5 未启动。既有门户大包、antd Drawer 弃用提示及其他存量条目状态不变；组件替换与回归范围在设计审核后的实施计划中单列，不提前关闭旧问题。

## 2026-11-09 产品体验走查 · 状态更新

- 全门户 17 路由实测走查（dev 环境，报告见当日会话交付）。**2026-11-10 修复轮已收口（仅走查 → 走查并修复）**：两条 P1 与四组 P2/P3 已修并提交本地 main（9c4c31e 问数参数受控日期输入 / 08190b0 MPI 搜索服务端化含 mpi-service q 契约 / ba02319 采集抽屉登记连接内联出路 / bbc7eeb 资产实例名中文化+qa 锁 / f1f2210 双驾驶舱来源与事件中文化 / 2913d6a 指标卡一致性与文案）；前端 41 测试+双 QA+构建、mpi-service 63 测试全绿，本地 mock 环境按原始失败序列复走全过。未推送，待用户明示。
- **2026-11-10 遗留项轮续收**（三提交）：eee937e（antd 两字按钮去自动插空格，ConfigProvider button.autoInsertSpace=false）/ 4e10aed（MPI 证据 SAME/DIFF 占位与影子三态中文口径 mpiEvidenceLine + 单测）/ 8f215fe（采集任务行主操作位「已暂停」禁用按钮改「启用」动作、归档改状态标签；任务表分页统一自研 Pager）。formatDateTime 跨年补年份经核 2026-10-05 复评轮已修且测试锁定（domain.test.ts），走查样例均为当年内日期，按已满足关闭。前端 45 测试+双 QA+构建全绿，本地复验（暂停/归档/分页/字距/证据三形态）全过。
- **同日推送与 dev 部署**：11 提交推送 origin/main（8414d31..c16fc30，含日期参数名兜底中文补丁）；dev 门户换 bundle D0tF2b3I（空 OIDC 键审核包、旧包留档 portal-dist.pre-uxfix-20261110），mpi-service 升镜像 0.2.1-uxfix-20261110（q 契约真实数据验证：规则命中/无命中两向通过），浏览器终验首页/MPI/采集/问数修复标记全过。
- antd v6 观察家族：DatePicker 的「已输入未确认」提交行为即 P1 根因，两处（问数页/问数治理试运行）已改受控原生日期输入规避；2026-10-22 记录的 Drawer `width` 弃用提示仍在案，后续统一按已安装版本迁移时合并复核。
- dev 门户部署版本偏差（**已解决 2026-11-10**）：线上曾包含本地 main 没有的「系统设置/退出登录」入口；当日部署把 dev 门户与 mpi-service 同步到 main（c16fc30），未知来源 bundle 已随重部署消亡并留档 `portal-dist.pre-uxfix-20261110` 可回溯。走查修复至此全部落 dev。

## 2026-10-23 v3 全站视觉重设计 · 状态更新

- 提交推送收口：用户已明示推送至 `origin/main`，提交前重新通过前端完整验证，原有大包/Drawer弃用观察继续在案；本次不执行远程部署。

- 已按用户指定 high-end-visual-design 完成门户 v3「银雾 · 精密工作台」：悬浮导航、双层工作面、排版与轻量动效，以及交付目录/验收详情布局。17路由的真实/演示、1280/1440共68组渲染检查与关键交互通过；补做1920对齐、减少动态偏好和80项目目录验收。
- 前端类型检查、38项测试、双QA与构建通过；JS主包约1.597MB（gzip493KB），沿用已有拆包候选，不增加排期。antd Drawer width弃用提示状态不变。
- 本次验证使用本地页面和浏览器内合成响应，真实院内标准评审/映射生效、质量复检、MPI决策、AI认证、交付证据及受控问数仍按已有环境验收边界处理；未执行远程部署、H4/H5或新的生产加固批次。


## 2026-10-22 全站页面重新审查与设计 · 状态更新

- 已完成门户 17 路由的逐页设计收敛、两种运行模式/两个桌面视口的 68 组渲染检查，以及目录筛选、键盘导航、深链、详情失败恢复与抽屉操作验收。标准映射错误的已发布标准查询参数、真实模式固定示例机构/负责人、缺失分数填 0 等问题已修复。
- 后续真实环境验收仍需使用已有业务数据复核标准评审/映射生效、复检回写、MPI 决策、AI 认证、交付证据及受控问数。此次仅用本地不可用状态、显式演示和浏览器内合成接口验证前端，不以此声称真实业务链已验收；不安排新批次。
- 已有 bundle 拆包候选仍在案：本次生产主包约 1.59MB（gzip 492KB），构建通过但保留 500KB 提示；不在本次设计中扩展构建架构。
- 新增未排期观察：antd v6 Drawer 的存量 `width` 属性产生弃用提示，后续统一按已安装版本迁移为 `size` 并复核两档抽屉宽度/焦点；当前未见功能故障。其余深度测试、CI 扩容与 H4/H5 仍遵守逐批批准纪律。
- 提交推送收口：用户已批准将本轮设计改造提交至 `origin/main`；提交前复跑类型检查、38 项测试、双 QA 和生产构建均通过。上述未排期事项状态不变，本次不执行远程部署。

> **性质**：当前阶段（线上内测与功能快速迭代）主动延后的系统性工作，阶段纪律见
> [AGENTS.md](../AGENTS.md)「约定」。本清单是唯一台账——工作中
> 认为必要的深度测试、安全扫描、网络安全、生产加固事项记到这里，不排入
> 当前迭代（用户明示除外）。
>
> **维护纪律**：每次完成对话的工作后更新本文件（新增条目 / 状态变化 / 条目
> 开始阻塞核心职责时升级标注）。验收报告中出现的同类延后项应归口到此，避免
> 多处散落。
>
> **阶段切换触发**：当延后项开始实质阻塞核心职责（如内测用户撞上安全缺陷、
> 性能瓶颈影响演示、多医院接入需要生产化），或整体成熟度到达临界时，在对话
> 中提醒「项目应该进入下一阶段，应该更新 agents 了」，由用户决策。

## 一、安全类

| # | 事项 | 现状与来源 | 建议批次 |
| --- | --- | --- | --- |
| S1 | 口令轮换批 — **部分完成 2026-08-27**：OM bot secret/OM demo/Superset spike/Doris root ✅（各闭环验证）；**RustFS AK/SK 残留**：被 SeaTunnel 运行中作业定义+双服务引用，需停机窗口 | 安全收敛批报告 | 维护窗口 |
| S2 | .env root 口令清理 — **完成 2026-08-27**：DORIS_PASSWORD 复位 quality_ro（重建隐患消除）、root 移 0600 文件、零残留复检 | 安全收敛批报告 | 完成 |
| S3 | Superset CSP 收紧 — **评估延后**：同源嵌入+Referer 白名单+allowed_domains 三层在位；显式 frame-ancestors 待生产域名定稿（G4 前鉴） | 安全收敛批报告 | 生产化批 |
| S4 | guest-token 缓存/限流 — **完成（2026-09-04，H2）**：限流（nginx 10r/m burst5）+ 按用户维度重设计——（用户 × 仪表盘）TTL 缓存（TTL-30s 安全边际、1000 条上限清过期）、令牌用户名 `portal-` 前缀隔离 Superset 真实账号、ENFORCED 取 JWT 身份 / DISABLED 回落共享访客；dev 实证签发+缓存命中 | 安全收敛批报告 + H2 批次 | **完成** |
| S5 | 网络隔离持久化 — **完成 2026-08-27**：edge-isolation-rules.sh 幂等 + systemd 自启 | 安全收敛批报告 | 完成 |
| S6 | 源库凭据面收敛复查：DM EP_TEST（可写测试账号）、各服务账号授权最小化复核 — **quality_ro 残留项完成 2026-09-02**：dev Doris 已 REVOKE 其对 `dataos_quality_acceptance` 的 SELECT，正负对照 + 失败路径复检验证（证据全部走 audit 表；发现并修正 dev runner 镜像钉旧 G5 tag 的漂移）；余项为全账号面复查 | G3/G5 已按分层授权交付（dataos_om_ro 等），未做全面审计 | 余项生产化批 |
| S7 | ai-ready 服务间 OIDC — **完成（truststore 余项收口 2026-09-04，H2）**：client+audience mapper+issuer 网关对齐；JWKS 自签容错以**内网 JWKS URI 直连**替代（AI_READY/QUALITY_RUNNER/control-plane 三处 jwks-uri 配置，issuer 声明仍按网关值校验；dev compose 已接内网 Keycloak）——免 truststore 工件与证书轮换耦合，truststore 方案留作生产拓扑需要 TLS JWKS 时的替代。注：mpi-service 同型代码未接（dev DISABLED/issuer 空，无现实通道），接线配方一行即成，留 H4 复查 | 安全收敛批报告 + H2 批次 | **完成** |
| S8 | data-api `/internal/**` 强制 OIDC 服务 token — **完成（2026-09-04，H2）**：控制面新增 `data-os.auth.internal-mode`（空值跟随全局；dev 全局 DISABLED 下 /internal/** 独立 ENFORCED，门户免登录迭代不受影响）；Keycloak client `dataos-data-api` + audience mapper（aud=data-os）；dev 实证：无 token 401 / aud=account 拒 401 / 真 token 200，X-API-Key 查询全链（OIDC registry 拉取 + Doris + 审计回写落库）通过；生产全局 ENFORCED 由既有主链承担 | G13 验收报告 + H2 批次 | **完成** |
| S9 | data-api 行级授权 fail-open 缺口 — **完成（2026-09-05，H3）**：CallSession 调决深化（鉴权→绑定→配额单一属主 + 唯一审计出口，全结局含 401/403/429 落审计）；`_hospitals_of` fail-closed（坏 JSON/非数组 → 403 HOSPITAL_SCOPE_INVALID，缺失仍 `["*"]` 与发放语义对齐）；catalog 端点不再绕过调决（配额/绑定照走，元数据读不审计）；registry 不可达收口 503 REGISTRY_UNAVAILABLE。dev 实证负例全过（坏 JSON Key query/export 403 + 审计落库、catalog 200） | 2026-09-04 全库架构走查实锤 + H3 批次（gate-data-api-h3-20260905.md §二） | **完成** |

## 二、生产加固类

| # | 事项 | 现状与来源 | 建议批次 |
| --- | --- | --- | --- |
| P1 | MiNiFi 生产化三收敛：部署完全脚本化、黑盒监控（位点滞后 / 桶断流 / 队列深度告警，补静默失败）、版本冻结 | G5 复盘结论：架构选型对、实现体验差；保留但设条件 | 生产化批 |
| P2 | OM 摄取 / dbt 摄取 / 声明式血缘登记编排进控制面「外部运行」统一状态机（现为脚本触发） | G1 延后项，G6/G7 沿用脚本（om-ingest-doris-assets.sh 等） | 生产化批 |
| P3 | **OM 升级完成并关闭（2026-09-04，H1 批次）**：1.5.11→1.6.0（迁移 263 条 SQL、G6 面零回归、认证链完好）；端点缺陷消除（glossaryTerms 200、testDefinition 85 条）；**余项全清**：① dbt 资产化全量恢复——TestCase 11→96（EP 锚点全在），根因三连：1.6 WorkflowConfig 只收 jwtToken（custom-oidc 被 extra_forbidden 拒）、dbt 1.10 产物 v12/v6 原生可吃但须剥离 metadata 新增键（invocation_started_at/quoting）、令牌时效靠 Keycloak per-client lifespan 1800s；v11 降维链退役；ES DiskThresholdMonitor 卡死事故已修（磁盘 94%→75% + 重启）②「35 条词表重放」判定伪命题（备份 glossary_term=0，35 为 testDefinition 1.5.11 内置数）③ 镜像默认 1.6.0 完成。**残留小项处置（2026-09-05）**：catalog 已补喂（dbt docs generate + 同法 scrub + dbtCatalogFilePath，提交 3d7d3c6）——DataModel=0 实锤为**结构性**：质量工程唯一 model 为 ephemeral，不进 catalog nodes，OM connector 拒建（日志明示）；是否物化一个 view model 属质量工程语义变更，**留用户裁决**。G11 产品 term 回写归 G11 面。历史诊断见 gate-om-upgrade-h1-20260904.md §二/§五/§六 与 gate-data-api-h3-20260905.md §六 | G7/G11 偏差 + 本批诊断实录 + G16c 复查 + H1 终局收口 + H3 姊妹项 | **完成（2026-09-04）**；DataModel 物化裁决待用户 |
| P4 | 遗留服务 `doris-medical` 的 root 连接收敛（data-ops 遗留资产处置） | G1 延后项 | 生产化批 |
| P5 | 断网缓冲容量上限与中转桶生命周期策略（演示验证至 10 分钟缩比，未测长时间大缓冲与桶清理） | G5 L2 缩比口径 | 生产化批 |
| P7 | 数据 API 大结果集异步导出至对象存储 + 下载 URL — **完成（2026-09-05，H3）**：V14 任务状态机（CAS 认领）+ data-api 流式执行（SSCursor→utf-8-sig CSV）→ RustFS 桶 `dataos-data-api-exports` → 鉴权下载回放（不走 presigned）；保留期 7 天 + 启动恢复（孤儿清算/PENDING 拾取）；`kind=export` 审计计入配额。dev 实证 146 行对账零误差（gate-data-api-h3-20260905.md §三） | G13 方案 §九 + H3 批次 | **完成** |
| P8 | 数据 API 网关级全局限流/熔断、审计回写失败持久化缓冲、调用方自助门户、合同变更通知 — **全项完成**：核心 2026-09-05（nginx `/dataapi/` 2r/s burst 40；Doris 熔断 5 连败→30s open；registry stale-grace 300s；审计 JSONL 持久缓冲幂等重放）；**余项 2026-09-10 收口（用户明示解除延后）**：V15 三表（订阅/合同事件/投递发件箱）+ 合同事件引擎（PUBLISHED/UPDATED/DEPRECATED/TEST + 字段级 diff + 版本自增，PUT 更新端点）+ HMAC 签名 webhook 推送（签名头与治理通知同形态）+ 轮询兜底通道 + data-api 自助面（/v1/me、/v1/usage/calls、/v1/contract-events、订阅 CRUD/TEST）+ 前端工作台合同区块。E2E 实证含收据-轮询逐事件对应；**修复 E2E 抓出的真缺陷**（DEPRECATED 后 Key 从 registry 消失致自助面 401——自助面认证语义改为 Key 身份，registry 保留下线服务 Key 标 serviceStatus，执行面仍只认 PUBLISHED）。详见 gate-data-api-h3-20260905.md §四/§八 | G13 方案 §九 + H3 批次 | **完成（全项）** |

## 三、深度测试类

| # | 事项 | 现状与来源 | 建议批次 |
| --- | --- | --- | --- |
| T1 | 全链路压测：SeaTunnel 摄取吞吐、Doris 写入与查询并发、门户 BFF 延迟基线 | 未做过系统性压测（各 gate 为功能验收） | 测试工程批 |
| T2 | MPI 匹配算法效果系统性评测（准确率/召回率评测集与阈值标定；现为规则演示档 + 合成数据） | **完成 2026-08-28（G14）**：冻结评测集 + FS 标定 + V2 影子评分上线（docs/validation/gate-mpi-g14-20260828.md） | 完成 |
| T5 | MPI 决策权混合策略与多源重标定 — **T5a 完成 2026-09-02（G15）含决策权切换**（docs/validation/gate-mpi-g15-20260902.md §五之二）；**重标定机制就绪 2026-09-02**：`MpiWeightEstimator`（估计数学单一属主）+ 报告式漂移检测 `MpiDriftReportTests`（-Ddrift.corpus 门控）+ 运行手册 docs/mpi-recalibration-runbook.md + dev 基线跑通（DRIFT 9/27 判为重采样噪声，判据沉淀在手册 §六）；**余项已收敛（2026-09-03 §四执行完毕）**：EP-REG 弱多源重锚 + 重标定完成（tVeto 0.42→-1.09，dev 否决 115→26 误否修复，T5 全项关闭，见 docs/validation/t5b-reanchor-20260903.md §七）；**待真实多源系统**（非同库跨表）接入后按手册重走触发评估 | G14 结论：加性 FS 自动化率结构性低于合取规则，切换需混合策略；评测为半合成口径，真实脏数据分布待多源验证 | 完成（弱多源）；真多源另触发 |
| T3 | 跨服务契约测试自动化（control-plane ↔ quality-runner ↔ mpi-service ↔ SeaTunnel/OM），替代各 gate 手工验收 | 各批 gate 清单手工执行 | 测试工程批 |
| T4 | 故障注入回归：断网/重启循环、组件不可达降级（503 面）、幂等重放等场景的自动化套件 | G5 L2/L3 手工演练过一轮 | 测试工程批 |

## 门户 UX 评审延后项（2026-09-14 critique 收口后余项）

| 编号 | 事项 | 说明 | 归口 |
|---|---|---|---|
| U1 | 平台运维页设计系统离群收编 | **完成 2026-09-14（余项修复轮）**：深色 hero 移除、PageHeader + 纸面探针摘要卡、字距/阴影回归规范 | 完成 |
| U2 | 队列选中态与可点行可达性 | **完成 2026-09-14（余项修复轮）**：两队列 aria-pressed、治理可点行键盘可达 + 焦点环 | 完成 |
| U3 | 效率层增强 | **部分完成 2026-09-14（余项修复轮）**：?issue=/?task= 深链 + ⌘K 命令面板已交付；MPI 批量决策仍逐条（保留条目，待真实复核量级评估再设计） | 部分完成 |
| U4 | MetricStrip 固定 6 列网格泛化 | **完成 2026-09-14（余项修复轮）**：.metrics/.metricStrip 改 auto-fit + 1px gap hairline，nth-child 补丁全删 | 完成 |

## AI Data 线候选（2026-09-15 四问拷问析出）

> 背景：grill-me 拷问「模块是否就绪 / 6C 如何体现 / Data-Juicer 如何集成 / 是否满足 AI ready 数据集要求」四问，
> 裁决口径为内部 gate 判据（机制就绪、证据真实、边界诚实）。

| 编号 | 事项 | 说明 | 归口 |
|---|---|---|---|
| AI-1 | 6C 检查项补厚 | **完成 2026-09-15（G17）**：10→14 项（column_description_coverage 新探针、chunk_deduplication、chunk_quality_share、ep_lineage_registration），icd/freshness 两项口径演进（可解析率 0.9886、活跃链路水位+dev SLA），OM 补 31 表 13 列描述（docs/validation/gate-ai-ready-g17-20260915.md §二）；**第二批完成 2026-09-16（G20）**：14→17（corpus_source_lag 语料水位、artifact_availability 双落在册对拍-新 rustfs_probe、fhir_mapping_coverage 条件占位），dev 终态 15 PASS + 2 N/A / Overall 1.0（gate-ai-ready-g20-20260916.md） | 完成 |
| AI-2 | 真实医疗语料入 AI 链（外部效度验证） | **完成 2026-09-15（G17）**：EP 域真实采集数据（1,967 处方 chunk，PII 零命中）走完 登记→构建→评估（1.0/CANDIDATE）→评测（recall 0.85/MRR 0.6575）→审批 CERTIFIED→SERVING；评测集 60 问入仓；顺带修复 H2 遗留的控制面→引擎 OIDC 断链 | 完成 |
| AI-3 | SERVING 产品再认证路径 | **完成 2026-09-16（G19）**：状态机新增唯一逆向流转 SERVING→ASSESSED（撤下重评估，两步确认动作同弃用型）；审批门不变量保全（CERTIFIED/SERVING 只经审批进入）；dev 实操 EP 产品 v0.3.0 完整再认证环（撤下→提交→批准→回上架，docs/validation/gate-ai-ready-g19-20260916.md）。零中断换版（serving 指针分离模型）如生产需要另立项 | 完成 |
| AI-4 | 构建 API 异步化 | **完成 2026-09-16（G20）**：V16 任务表 + CAS 认领 worker（单线程执行、启动孤儿清算）+ POST /build 202 投递（双层互斥）+ 门户轮询任务面；dev 实测 202→RUNNING→SUCCEEDED（~6s/732 chunk）、互斥 409、孤儿清扫后可重投（docs/validation/gate-ai-ready-g20-20260916.md）。**余项归 AI-5** | 完成 |
| AI-5 | AI 构建任务终态 webhook 外发（独立通知 outbox） | 任务终态现为持久化+门户轮询呈现；governance_notifications.issue_id 是 NOT NULL FK（治理域锚定），AI 构建事件须独立 outbox（租约/退避语义同款）；多实例部署的执行面租主比对同窗 | 生产化批候选 |

注：Data-Juicer 真实引入维持「网络恢复后替换执行器后端、Recipe 不变」的条件挂起（G10 延后清单在案），本次口径重申，无状态变化。

## 变更记录

- 2026-08-22：建立台账，归口 G1-G7 各验收报告延后项为首批条目（S1-S6 / P1-P5 / T1-T4）。
- 2026-08-27：G9 交付新增 S7（ai-ready 服务间认证切 OIDC）；无其他新增。
- 2026-08-27（G11）：P3 OM 实例缺陷证据增补（glossaryTerms 引用解析/端点面），升级评估优先级上调。
- 2026-08-27（安全收敛批·A）：P3 诊断定案——容器重建排除运行态损坏，OM 升级为唯一修复路径；重建后全功能面复验零回归（三库对账 PASS）。
- 2026-08-27（G13）：新增 P7（异步导出）、P8（网关级限流等）、S8（/internal OIDC 化）；交付面见 docs/validation/gate-tob-data-api-g13-20260827.md。
- 2026-08-27（安全收敛批·收尾）：S2/S4/S5/S7 完成、S1 部分（RustFS 残留需停机窗口）、S3 评估延后；**运维须知：OM bot secret 轮换须同时更新两个 env 键（DATAOS_OPENMETADATA_CLIENT_SECRET / DATAOS_OM_INGEST_CLIENT_SECRET）+ 0600 文件**（本轮漏键曾致 BFF 断链）。
- 2026-08-28（G14）：T2 完成（评测集+标定+影子评分）；新增 T5（混合策略切换实验+多源重标定）。
- 2026-09-01（Decision Intelligence Roadmap 评审）：无新增延后项；AI 行/列/指标权限、查询证据、拒答与黄金问题回归被定义为未来功能准入门，不归入当前延后加固；OM `glossaryTerms` 版本缺陷继续归口 P3。
- 2026-09-01（下一阶段计划）：无新增安全/生产加固/深度测试项；T5 在计划中拆分为可立即执行的混合策略影子实验（T5a）与须等待真实多源的重标定/决策切换（T5b），在实际实施验收前保持原条目状态；T1/P3/S8 等既有延后边界不并入 G15–G17。
- 2026-09-02（G15）：T5a 完成（混合引擎+评测+影子上线）；T5b（切换裁决与多源重标定）留条目。
- 2026-09-02（G16a 盘点）：无新增安全/生产加固/深度测试项；EP_TEST 盘点确认 `PATIENT` 表含 `PASSWORD`/`CREDENTIALS`/`WECHAT_OPEN_ID` 敏感列，作为 G16b 采集作业级排除约束处理（写入主线计划 §4.1），不立延后项；T5 触发条件部分成立——患者域（C 端注册路径）与门诊路径构成弱多源，待 G16b 入仓后按手册执行。
- 2026-09-03（G16b 交付）：**T5 弱多源首轮读数完成**——EP-REG 第二身份流上线、双流 rebuild（1,493 对）、漂移报告 DRIFT 18/27（card 结构性缺失主导），按手册 §三裁决不更新 packaged；**T5 余项**收敛为：语料生成器按双流真实候选构成重锚（NEG_RATIO 单源锚定失效）+ 注册流人工锚点补充 + 重锚后再评估重标定（`docs/validation/gate-ep-g16b-20260903.md` §四）。S5 隔离脚本按既定豁免机制扩展（SeaTunnel 静态 IP 单项白名单，防横向语义不变），非安全削弱，不立新条目。新增小项：双流 rebuild 同步端点耗时约 5 分钟（1,493 对），规模增长时接外部运行生命周期（P2 编排项顺带）。
- 2026-09-03（G16c 交付）：8 表（ORDER 交易域+机构维度）+ ep_mz_ypcfmx 现代化全链验收（docs/validation/gate-ep-g16c-20260903.md）；**P3 范围扩大**——OM dbt 资产化面（DataModel+TestCase）实效为零，升级窗口一并验证；rr 降维工具收敛上限补丁（batch_results 预剥离）已入库；G16b 报告 DataModel 表述已更正。G16d 候选：INSTITUTION_DRUG_CATALOG 系 + 药品主数据 + PATIENT_MEDICINE/ADDRESS。
- 2026-09-03（G16d 交付）：14 表（机构药品目录系+药品主数据+患者用药/地址）全链验收，35/35 规则全绿、14 表对账精确一致（docs/validation/gate-ep-g16d-20260903.md）；无新增延后项。两条工程事实入档：Doris stream load 标签 ≤128 字符、质量选择器 ≤42 字符（失败表 64 预算）——后续批次命名须先算预算。
- 2026-09-03（T5b 重锚）：语料 NEG_RATIO 重锚 + 跨流真实正样本 + 4 条派生锚点入仓库（57/57 全绿）；重锚后 DRIFT 23/27（真实信号：name.mAgree→0.804、gender.mDisagree→0.152、tVeto 零误否界→-1.09），锚点实证现行 tVeto 双流误否。**T5 余项收敛为单项：§四 重标定执行（人工决策，证据与建议见 docs/validation/t5b-reanchor-20260903.md §五）**。
- 2026-09-03（T5b §四 执行）：重标定完成——packaged 更新（tVeto 0.42→-1.09 等）、估计器双参安全审计口径入仓库、57/57 全绿、dev rebuild 否决 115→26（误否修复）、AUTO 360 不动。**T5 全项关闭**（下一真实来源系统接入后按手册重走触发评估）。详见 docs/validation/t5b-reanchor-20260903.md §七。
- 2026-09-03（G16e 交付）：消费面深化——Superset 4 数据集+4 图表挂 dashboard 2、Data API 两数据集（科室日汇总/用药日汇总）实调对账零误差（docs/validation/gate-ep-g16e-20260903.md）。无新增延后项；data-api registry 缓存 30s（新 Key 延迟可见）为运维口径记录。
- 2026-09-03（生产化批次评审）：产出 docs/production-hardening-batch-plan-20260903.md——备忘账 17 条活跃项划分为 H1（OM 升级）/H2（认证）/H3（Data API）/H4（编排运维）/H5（测试工程）五批次（26-40 人日），含四项事实核查与依赖关系；T5 条目行同步 §四 完成状态。批次执行仍待用户逐批明示；阶段定位提醒已按 AGENTS.md 纪律向用户正式提出。
- 2026-09-04（H1 批次·用户批准）：OM 1.5.11→1.6.0 升级执行完毕（gate-om-upgrade-h1-20260904.md）——P3 主体关闭，三项余项留条目；AGENTS.md 阶段定位切换为「生产化收口与功能迭代并行」（用户裁决）。载荷坑入记忆：crash-loop 容器内 exec 跑 migrate 会被重启杀死（须 compose run --rm）；1.6 首启 ES 重建约 5-8 分钟。
- 2026-09-04（文档对齐 + 架构走查）：README/docs 一致性核对修正 4 份文档（CONTEXT.md 证据形状、environment-access-reference 的 Doris 库范围与 dataos_quality_ro 边界、technical-architecture 的 MPI 基线 HAPI FHIR→mpi-service 与分析端点、deploy/production/README 通知必配项 HEALTH_URL 改可选）；全库架构走查（improve-codebase-architecture）产出 7 候选报告（浏览器临时文件，未入仓），**新增 S9**（data-api fail-open 实锤，归 H3）。
- 2026-09-04（H1 余项追记）：glossaryTerms 写路径修复实证——**UUID 引用跨版本解析失败、名字引用可用**（重要 API 事实，om-sync-ai-product.sh 已修仓库侧）；dbt 摄取恢复升级为「ingestion 1.6 认证形态适配」工程项（0.5-1 人日，七次重跑线索齐全 dev /tmp/om16-g7-retry*.log），保留 P3 余项；om-ingest 三脚本默认镜像已切 1.6.0（仓库侧）。
- 2026-09-05（H3 批次·用户批准 + 两姊妹项）：**S9/P7/P8 核心全部关闭**（CallSession 调决深化 + fail-closed；异步导出至 RustFS + 鉴权下载 146 行零误差对账；限流/熔断/stale-grace/审计持久缓冲全实证）——gate-data-api-h3-20260905.md；P8 余项（自助门户/合同通知）改写为延后口径。姊妹项：① P3 残留小项 catalog 补喂完成，DataModel=0 实锤结构性（ephemeral-only），物化裁决留用户；② H2 未竟面「生产 ENFORCED 门户用户链」归档 deploy/production（keycloak-portal-seed.sh + build-portal.sh + README），dev PKCE 全流程 + 浏览器登录实证，四个载荷坑入档（KC26 声明式 userProfile 静默丢属性、users PUT 整实体替换、VERIFY_PROFILE 拦首登、PKCE 需 secure context）。dev 运行态切 0.2.0-h3-20260905 双镜像（V14 迁移成功，RustFS 新桶在位）。
- 2026-09-10（P8 余项收口·用户明示解除延后）：**P8 全项关闭**——自助门户（data-api /v1/me、/v1/usage/calls、/v1/contract-events、订阅 CRUD/TEST）+ 合同变更通知（V15 三表、事件引擎含字段级 diff 与版本自增、HMAC 签名 webhook 推送与治理通知同签名形态、轮询兜底、订阅端点策略默认公网 HTTPS）+ 前端工作台合同/导出区块。E2E 收据-轮询逐事件对应实证；**修复 E2E 抓出的真缺陷**（DEPRECATED 后 Key 从 registry 消失致自助面 401——自助面认证语义 = Key 身份而非「服务在售」，registry 保留 DEPRECATED 服务 Key 标 serviceStatus + deprecatedServices 契约视图，执行面仍只认 PUBLISHED）；载荷坑：@Value 裸属性名对 DATAOS_DATA_API_* 形态 env 键不适用宽松绑定（application.yml 显式 ${ENV:default} 声明解决）。测试基线 control-plane 211/211、data-api 44/44、前端全绿；dev 切 0.2.0-h3p8-20260910 双镜像（V15 迁移成功）。
- 2026-09-14（门户 9 页 UX 评审收口）：impeccable critique（21/40 基线，快照 prototype/.impeccable/critique/，工具态已 gitignore）后四批次收口——P0 数据服务/AI Data 布局错位四连（新建表单进 Drawer、两栏工作区、详情容器左缘统一、概览 auto-fit）；P1 硬缺陷（MPI metricStrip 裸渲染、治理排行恒"1"、RuntimeStatusBanner 部分载荷白屏、window.prompt 取消提交空值、平台运维加载态误报）；P1 全站分页（usePaged+Pager 铺开 6 页面 11 处，含 MPI 100 条截断诚实提示）；P1 去品牌（OpenMetadata×6/Superset 全清 + AI 枚举中文口径 + qa 正则锁）；P2 动作过载（任务行 7→≤4 按钮+更多菜单、弃用/下线两步确认、首页死胡同、治理红色警示去重、分析空态锚点）。发现并修复两类工程坑：hooks 早退分支违规（AIDataDetail/DataServices/AIData rail，启动即白屏，经 index.html 临时错误陷阱定位）；qa 正则锁大小写敏感设计（@superset-ui 包名小写不受 /Superset/ 锁影响）。余项 U1-U4 立条目。
- 2026-09-14（UX 余项修复轮·用户「继续修复余项」）：U1/U2/U4 完成、U3 部分完成——平台运维页收编设计系统（PageHeader+纸面探针卡，⌘K 面板与命令原语复用 Drawer 焦点语义）；队列选中态 aria-pressed 与可点行键盘可达；指标带 auto-fit hairline 泛化（两项原语统一技法，删全部 nth-child 边框补丁）；?issue=/?task= 深链（读参数+replaceState 回写，对齐 ?asset= 口径）与全局命令面板（⌘K，listbox/option 语义，技术域入口按角色过滤）。U3 余下「MPI 批量决策」保留条目——按评审口径，批量决策需先看真实复核量级（dev 7 条/日 vs 上线后量级）再定交互形态，不宜先造。提交 8b848e8..5046942，每步全绿。
- 2026-09-15（AI Data 四问拷问·grill-me）：定稿内部 gate 答底稿——①就绪=机制面（G8–G12 全交付）+ 三边界声明；②6C 三层展开+主动标界（六维框架/10 检查项/Profile 加权阈值）；③Data-Juicer 维持条件挂起、降级裁决讲成架构资产（Recipe 语义对齐+执行器可替换）；④满足要求双层拆开（机制自证满足/真实语料外部效度未证）。新增 AI-1（6C 检查项补厚）、AI-2（真实医疗语料入 AI 链）两条候选，不排期。
- 2026-09-15（G17 交付）：**AI-1/AI-2 全部关闭**——6C 检查项 10→14（含 icd/freshness 口径演进）+ OM 补 31 表 13 列；EP 真实采集语料 1,967 chunk 全链至 SERVING（评估 1.0、评测 recall 0.85/MRR 0.6575、PII 零命中），评测集 60 问入仓（docs/validation/gate-ai-ready-g17-20260915.md）。**S7 追记**：H2 批次遗漏的控制面→引擎 OIDC 透传（compose 仅静态令牌、引擎 S7 后只认 OIDC，自 G12 后该链路未复测）由 G17 实测踩出并修复（deploy/dev compose 补三件套）；工程坑三条入档（评测集正则灾难性回溯、空表 SUM NULL 判 0、/evaluate ORDER BY 确定性）。
- 2026-09-16（G18 交付）：AI Data 工作流闭环——引擎 POST /build（构建执行面 API 化，reset_before_write）+ 控制面 recipeRef 解析序（请求??版本登记，门户 build 按钮真实构建）+ /ai-data?product= 深链；**真实语料飞轮首轮**：失败归因（时分秒稀释日期 token，ENT+替诺福韦簇 6/9）→ feedback→处置→recipe v1.1（date_only_columns）→ v0.3.0 经 build API 19s 完成→评测 recall 0.9833/MRR 0.9208（docs/validation/gate-ai-ready-g18-20260916.md）。飞轮中实抓两个真缺陷修复：write_doris 逐行连接 504（362/1967 部分写入现场，批量 executemany 后 19s）、Java Stream.findFirst 对 null recipeRef 的 NPE。新增 AI-3（SERVING 再认证路径缺口）、AI-4（构建异步化）。dev 切 0.2.0-g18-20260915 双镜像。
- 2026-09-16（G19 交付）：**AI-3 关闭**——SERVING→ASSESSED 唯一逆向流转（撤下重评估），审批门不变量零改动；门户两步确认动作；dev 实操 EP 产品 v0.3.0 完整再认证环闭合（两代版本两次审批，docs/validation/gate-ai-ready-g19-20260916.md）；dev control-plane 切 0.2.0-g19-20260916、门户 dist 热更。零中断换版（serving 指针分离）留档不立项。
- 2026-09-16（G20 交付）：**AI-4 关闭 + 检查项补厚第二批（14→17）**——V16 ai_data_build_job 任务态（CAS 认领/单线程执行/启动孤儿清算，先例对齐 V14 异步导出）+ POST /build 202 投递（产品级活动检查 + 版本 build_status CAS 双层互斥）+ 门户轮询与「构建任务」区块；新检查 corpus_source_lag / artifact_availability（rustfs_probe）/ fhir_mapping_coverage（条件占位），dev 终态 15 PASS + 2 N/A / Overall 1.0。**飞轮式实抓真缺陷一个**：corpus_source_lag 公式反向（首测 311.42h WARN，真实 0——语料新于源水位；修复含 built_at UTC→+08 壁钟归一，会话时区偏差在差值中相消）。新增 AI-5（AI 构建终态 webhook 独立 outbox + 多实例租主比对，生产化批候选）。dev 切 0.2.0-g20-20260916 双镜像 + 门户 dist 热更；工程坑：版本状态 CAS 自阻断（终态回写须无条件）、nginx 缓存容器 IP 老坑重现（重建后端必重启 portal）。
- 2026-09-16（G20 追记·用户实测报告）：**dev 门户登录门误入包**——本机遗留 `prototype/.env.production`（H3 登录链验证配置，未入仓）被 Vite 生产模式自动加载，npm run build 出的 dev 门户 dist 带 OIDC 登录门；用户点登录报 `ERR_CERT_AUTHORITY_INVALID`（dev 网关 8443 自签证书浏览器不信任），且该门在非 localhost HTTP origin 上本就无法完成（PKCE 需 secure context）。处置：删除遗留文件、重建无门 dist（bundle 无 8443/realms 串实证）、重发 dev portal-dist；G18/G19 轮 dist 同配方带门追认在 gate 文档；「部署 dev portal-dist 前查 bundle」守卫记 deploy/dev/README.md。无新增延后项。
- 2026-09-18（文档一致性巡检 + README 重制）：常驻文档对照实现检查——修正 3 处失真（AGENTS.md 子工程清单五→六、补 `services/data-api/`；根 README 与 `docs/architecture/ai-ready-data.md` 的「待 G8 评审批准」注记改为实施基线，依据 gate-ai-ready-g8-20260827 验收 8/8）；根 README 按 readme-generator 重制（名片式首屏 + `assets/banner.webp`/`features.webp` 两图 + 六子工程职责表，文档地图、运行模式边界与命令保留）；GitHub description/topics 更新（9 topics）。无新增延后项。
- 2026-09-20（下一阶段功能补齐规划）：形成 G21–G26 计划，范围限定为现有功能可信基线、数据标准、标准映射、管理/运营中心、交付中心与受控问数；无新增安全/生产加固/系统性深测条目。生产 Compose 补齐仍归 H4 复查，完整 CI 矩阵与跨服务自动化仍归 H5/T3，不并入功能提交；计划待用户批准，尚未启动 G21。
- 2026-09-21（G21 功能可信基线收口）：CI 恢复全绿（2026-09-14 起连续 8 红后首绿，run 35527419117）+ 两服务镜像 CVE 清零 + data-api claim 双缺陷/审计回写/Key 管理员专享 + ai-ready 清单真实性（manifest_probe，检查批 17→18）+ dev 分析看板 503 根因闭环（FAB protect() 对 Public 持有权限跳过 JWT 校验——嵌入链授权迁专用角色 embedded_guest，永不挂 Public，守卫记 dev Superset 配置注释）。新增三项延后候选：① quality-runner CI 安装清单与 pyproject 双轨漂移（本轮已按 import 闭包补全，正路是 CI 从 pyproject 派生安装）；② dbt-core 1.10→1.12 升级仅本地测试验证，dev 重部署后 quality/dbt 项目真实运行待核验；③ mpi-service 依赖 CVE 面未扫（CI 无 mpi job，Spring Boot 3.4.x 栈同款暴露，归 H5 CI 矩阵）。
- 2026-09-21（G22+G24 交付）：数据标准中心（V17 五表 + 12 固定接口 + 同步重试补口、不可变版本/评审发布/停用、OM 词表投影 SYNC_PENDING 闭环、CSV/JSON 导入 dry-run 先行、FHIR 导出无内部标识）与运营投影（/api/v1/operations 三接口、驾驶舱去静态化、运营中心一级路由、横幅组件覆盖数、MPI 条件客户端）落成；control-plane 238/238 + 门户全链 + CI 绿（35551955796）。两 gate 的 dev 真实链路证据已于 2026-09-21 补齐（镜像 0.2.0-g22-g24-20260921 上 dev；OM 词表「数据标准」实投影 SYNCED 且术语可见、摘要/明细真实数据对拍一致、MPI 投影 UP/1128、Superset 503 诚实降级——见两份 gate 文档 dev 证据节）。**dev 实测再抓真缺陷一个**：OM 1.6 CreateGlossaryTerm.glossary 只收词表名/fqn 字符串（对象 400、裸 id 404），初版客户端已修正。新增延后候选：① 运营投影的下钻 deepLink 目前覆盖五个门户路由，问题闭环/合同视图入口随 G23 补；② 标准导入 CSV 校验错误只带行号不带列定位（可用性项）。
- 2026-09-21（G23 标准映射交付）：V18 五表 + mapping 模块（checksum 门控激活/指针 CAS 并发/回退/受控转换白名单）+ 质量执行器只读聚合验证契约（登记面 + 聚合输出无行数据）+ ai-ready fhir_mapping_coverage 换 ACTIVE 映射覆盖率投影（N/A/FAIL 双向 dev 实测）+ 门户映射页接真与治理导航三入口；dev 以 ods_ep.ep_mz_cfzb 完成导入→验证（99.86% 覆盖率/11423 行）→评审→生效→影响→回退全链。dev 实抓并修复两处设计缺陷（空草稿建集被误拦、无 ACTIVE 映射时覆盖率应为 null）。新增延后候选：① 映射验证阈值（0.90/0.98）与窗口为常量，门户不可配置；② 生产 ENFORCED 下 ai-ready→控制面投影的带角色 token（当前 dev 公开端点免鉴权直读），归 H4/H5 鉴权矩阵。
- 2026-09-22（G25 交付中心交付）：V19 四表 + delivery 模块（10 固定接口、READY 前逐项可交付性阻断、幂等键快照/状态动作、白名单证据包 fail-closed 清洗器）+ 门户交付中心一级路由闭环；dev 以 Dashboard+Data Service+SERVING AI 产品完成建项→验收→下载全链，checksum 与白名单逐项复核通过（docs/validation/gate-g25-20260922.md）。dev 实抓并修正一处口径（合同证据=定义行可读，事件史可为空如实呈现）。新增延后候选：① 交付项目无删除/取消端点（误建项目只能留 DRAFT）；② 多交付项大项目提交时逐项远程证据采集为串行（OM/Superset 时延放大），规模化后并行化；③ `GET /api/v1/data-services` 不带 tenantId 返回 0（controller 未走 TenantScope 默认租户解析，`?tenantId=default` 正常）——G25 顺带发现的既有行为，与交付链无关。
- 2026-09-23（G26 受控智能问数交付）：V20 两表 + assistant 模块（确定性匹配/统一拒答信封/逐次审计）+ data-api 首个 internal 路由（资源侧 JWT fail-closed、复用执行器与机构范围/熔断/审计）+ 门户问数页接真；dev 三问题与 Doris 人工 SQL 零误差、五类拒答全实测、反馈追溯落库（docs/validation/gate-g26-20260923.md，含 S-1~S-9 阶段总验收核对——G21–G26 系列收官）。dev 实抓两处老坑重现并修复：JDK HttpClient h2c 丢请求体（须 AdapterHttp 强制 HTTP/1.1）、@Value 不认 DATAOS_* 连写 env（application.yml 显式声明）。新增延后候选：① 已验证问题无管理接口（种子/改库口，DEPRECATED 下线需 DB 运维）；② 限流为单实例进程内滑窗（多副本需共享存储）；③ SERVICE_OFFLINE 拒答粒度（未知 code 与未发布不可区分）；④ 问数审计行无保留策略。
- 2026-09-23（G27 问数治理面交付）：V21 事件表 + 治理八接口（草稿生命周期 + 试运行发布门 + 停用/重新起草 + 事件留痕）+ SERVICE_OFFLINE 拒答粒度修正 + 门户专业工作区治理区块；dev 治理演练 27 项全过、粒度修正双向实证（真实 DEPRECATED 服务 vs 未知服务）、真实浏览器视觉验收通过（docs/validation/gate-g27-20260923.md）。dev 实抓部署坑一条：control-plane Dockerfile 拷预构建 jar，只 mvn test 不产包 → 镜像静默旧版（Flyway 无错不迁移）；守卫=部署前核对镜像内 jar 迁移清单。新增延后候选：① 治理列表/事件无分页；② 参数 Schema 编辑器缺 values/defaultValue 编辑入口（已有值透传保留）；③ 问数审计无管理/导出面。
- 2026-09-23（G27 余项收口）：三个延后项当轮关闭——治理/事件/审计分页（usePaged+Pager 与服务端分页）、Schema 编辑器 defaultValue/枚举入口、审计管理面（列表/过滤/CSV 导出/反馈列，角色=治理列表集）。dev 实抓并修复一处真缺陷：删除问题的事件 DB 留痕但 events 端点 requireQuestion 404，「按 code 可追溯」API 层不可达——修正为问题或事件任一存在即返回。视觉两连修（540px Drawer 换紧凑列表；.sourceList strong 特异性压 flex 的 CSS Modules 教训）。无新增延后项；审计保留策略仍留 G26 条目。
- 2026-10-04（G2G 批次 1 第一刀交付）：数据源深水区——连接登记（V22 connection_json，白名单非敏感键）+ 目录三段懒加载 + 受控 SQL 查询 + 门户 SourceExplorer（docs/validation/gate-g2g-b1-explorer-20261004.md）。新增延后候选三项：① Oracle 方言的 query 包层不兼容（LIMIT 语法 vs FETCH FIRST，Oracle 源浏览可用但查询需方言分支）；② `setQueryTimeout(10s)` 仅 H2 实测，真实 PG/MySQL/Doris/Dameng 驱动超时行为待 dev 真实源验证；③ 受控查询超时/方言错误目前统一 400 带驱动消息（ErrorMessages.safe 截断 240 字符），生产源驱动报文泄敏面待复核。
- 2026-10-04（G2G 批次 1 第二刀交付）：采集任务深水区——V23 structured_json、StructuredTaskCompiler（表/SQL 双形态意图→服务端编译）、复制端点、水位暴露、门户 JobStructuredForm（docs/validation/gate-g2g-b1-structured-task-20261004.md）。新增延后候选三项：① 增量采集仅支持时间序列键（整数位点回放需外部执行器能力，SeaTunnel JDBC 无此语义）；② 结构化多表批量建任务为前端循环（无事务包边，中断出部分创建——每 job 独立完整，规模化后端可加批量端点）；③ SQL 形态的 ${last_success_time} 占位符由编写者自行放置，编译器不校验其存在（漏写退化为全量读取，靠目标表幂等兜底）。实抓真缺陷一个：编辑回填被挂载 effect 清空（StrictMode 双调用绕过首帧跳过修复，终版以「上次源 id」ref 判定）。
- 2026-10-04（G2G 批次 2 首刀交付）：质量规则动态化——V24 定义台账 + runner rulegen 编译器（8 类单表谓词 → dbt singular test）+ 推送链 + 门户管理面（docs/validation/gate-g2g-b2-dynamic-rules-20261004.md）。新增延后候选：① 第二刀 8 类跨表/统计/时间宏 + VAL_SET 字典引用接标准中心；② 动态规则目标域限 Doris 业务库表（dbt 只读面），nema 任意数据源目标不在本批；③ 推送在事务内，极端崩溃场景 runner 残留孤儿规则（同 rule_id 再保存收敛，无补偿协议）；④ dev Keycloak 需为控制面 client 加 quality:admin scope（部署侧动作，未配前 OIDC 链 403）；⑤ 整行形状规则的证据白名单列不存在时 dbt 以 error 呈现（无预检）。工程坑：sqlite ATTACH data_os 才能建带前缀表（CREATE INDEX/ADD COLUMN IF NOT EXISTS 须跳过）；disable_rule 按 enabled=TRUE 收窄保幂等 404。
- 2026-10-04（G2G 批次 2 第二刀交付·批次收官）：7 类跨表/统计/时间宏 + VAL_SET 标准值域字典引用（保存时快照）——nema 16 类规则语义全数移植（docs/validation/gate-g2g-b2-dynamic-rules-cut2-20261004.md）。新增延后候选：① TIME_CONTINUITY 无检查窗口参数（全历史断档检测，nema M/N 评分口径归批次 3）；② VAL_SET 标准快照无自动跟随/漂移告警（标准值域变更需重存规则）；③ 宏类 SQL 为 Doris 方言（REGEXP/TIMESTAMPDIFF/LAG），跨方言不可移植（目标域本就限 Doris，记录在案）。首刀遗留不变：推送孤儿收敛、dev Keycloak quality:admin scope、白名单列无预检。
- 2026-10-04（G2G 批次 3 交付·收官）：质量评分模型平移——runner 规则级评分（通用行数公式/统计一致率/二元）+ 控制面维度均分→加权总分→等级聚合 + 单一生效评分标准（V25）+ 驾驶舱评分面板（docs/validation/gate-g2g-b3-quality-score-20261004.md）。新增延后候选：① 评分只覆盖终态运行（无运行/外部 finding 不进均值，总分 NULL 时等级为空）；② TIME_CONTINUITY 二元得分（M/N 窗口口径需执行时计算）；③ total_rows 每次失败运行对业务库全表 COUNT（超大表成本，可缓存/限流）；④ dev 真实链路部署侧同步欠账（含批次 2 遗留的 Keycloak quality:admin scope）。工程坑：H2 拒绝 DISTINCT×窗口函数组合（改 ROW_NUMBER 子查询）；测试种子 run id 超 VARCHAR(36)。
- 2026-10-04（G2G 批次 4 第一刀交付）：前置机节点域——V26 台账 + 中心 TCP 探活（三态衍生）+ 平台运维页面板（docs/validation/gate-g2g-b4-edge-nodes-20261004.md）。新增延后候选：① 探测为手动同步（无后台调度/告警/时序历史）；② TCP 可达 ≠ MiNiFi flow 健康（水位卡在第二刀）；③ 院内隔离网段探测依赖控制面网络位置（须经运维通道）。第二刀待续：部署登记面 + 采集水位卡。
- 2026-10-04（G2G 批次 4 第二刀交付·批次收官）：部署登记面 + 采集水位卡——V27 发布台账、runner 白名单聚合水位端点、控制面代理、门户水位卡/发布抽屉（docs/validation/gate-g2g-b4-edge-deploy-20261004.md）。新增延后候选：① 水位表白名单硬编码（cfzb/ypcfmx + UPDATE_TIME 列），新边缘表入卡需改代码；② 发布登记无制品二进制与真实性校验（人工登记事实）；③ 水位聚合无缓存，COUNT(*) 随表线性；④ rowMoreToggle 打开后滚动不重算（菜单随行滚动，极端位置可能与容器边缘相切，从简不关）。共享面修复：行内更多菜单在表格滚动容器内的裁切（下/上/夹取三分支定位），采集任务表与前置机表两处接线。工程坑：mock 通配路由遮蔽新端点（分支顺序）；details toggle 事件异步派发（同步测量假阴性）；单行表两侧空间都不足时 GAP 约束冲突（下界退容器顶）。
- 2026-10-05（G2G 批次 5 第一刀交付）：周期调度接线——DolphinHttp/DolphinBinding 抽取（适配器行为保持零测试修改）、DolphinScheduleClient（DS 3.4.1 schedules API 全代理）、JobScheduleController 六端点（守卫 409/404/400）、JobConfigService 校验按执行通道分流（修复 DS 绑定装不进 config 校验的真实缺口）、门户执行通道选择 + 调度抽屉（五预设编译/高级 cron/预览双源/上下线/两步删除）（docs/validation/gate-g2g-b5-scheduling-20261005.md）。新增延后候选：① DS 定时触发不产生 control-plane run 行（调度实例视图=第二刀实时代理）；② 调度变更无 data-os 侧审计（依赖 DS 日志）；③ 简易预设外周期形态须高级模式（跨月每 N 天等 cron 不可精确表达）；④ 既有配置抽屉对 DS 任务仍显示 SeaTunnel 模板编辑器（后端正确拒绝但体验待改绑定编辑，第二刀）；⑤ LOCAL 预览与 DS quartz 在 L/W/# 罕见表达式可能不一致（来源标注缓解）；⑥ dev 真实 DS schedules 链路未核验（本地契约面齐备，dev 部署同步欠账沿批次 2-4 同批）。工程坑：ConcurrentHashMap 禁 null 值（stub NPE→500 被误判瞬态）；受控 select value 无对应 option 显示回落；submitJob 通道守卫顺序。
- 2026-10-05（G2G 批次 5 第二刀交付·批次收官）：调度实例与补数中文化——DolphinInstanceClient（实例/任务/日志 tail/终止重跑/COMPLEMENT_DATA 补数）、六端点含服务端状态前置校验、调度抽屉双页签、DS 任务配置抽屉绑定编辑（docs/validation/gate-g2g-b5-instances-20261005.md，提交 e1835de）。新增延后候选：① 实例动作无自动轮询（手动刷新）；② 日志 tail 无续读/下载（skipLineNum 能力未暴露）；③ nema 挂起/恢复/批量重试/执行进度未平移；④ 极老实例归属校验可能 409 误拒（分页 100 条外走任务面兜底）；⑤ 补数并行模式参数未暴露（默认串行）；⑥ dev 真实 DS 调度链路（批次 5 两刀）未核验（dev 部署同步欠账与批次 2-4 同批）。工程坑：mock 路由独立分支须完整覆盖子路径（漏 stop|retry 掉进通配 404）；脚本失败回滚导致补丁半落地（footer 落 body 丢，浏览器核验兜住）。
- 2026-10-05（G2G 批次 6 交付）：MPI 实战参数移植——nema empi 修正规则+双阈值以 data-os 口径重写为基线判定器（NemaBaselineComparator，test 侧），冻结语料全量对拍 T5 混合引擎，首轮报告入仓（eval/reports/nema-baseline-report.json，覆盖 26%/带一致 41.4%/红线格全零/LINK→REVIEW 1536 全落有意收紧守卫带）；裁决：不建运行时参数面（权重锁定纪律）、不按 nema 放宽（错并代价约束）（docs/validation/gate-g2g-b6-mpi-baseline-20261005.md）。新增延后候选：① nema 生产环境若曾偏离默认阈值无从取证（基线取 AlgoConstants 默认）；② 出生日期类 2 条规则因字段缺失不可移植（匹配面引入生日可补）；③ 对拍报告无 API/UI 暴露（eval 素材定位，复跑测试再生）。
- 2026-10-05（G2G 批次 7 交付·系列收官）：Keycloak 统一认证收口——服务间种子脚本（幂等补件不换 secret）、认证矩阵文档（六链×client×scope×audience×env 键）、auth-smoke 冒烟（JWKS 复刻被调方验签+claims 断言）；dev 真实 Keycloak 实测：种子二跑 22 项在位零重建、五链冒烟全绿含 quality:admin（**批次 2 欠账就此关闭**）（docs/validation/gate-g2g-b7-auth-unification-20261005.md）。新增延后候选：① dev 切 ENFORCED 整链验证（运行策略变更须用户裁决）；② 控制面→MPI 投影的 OIDC client（现无消费代码，MPI ENFORCED 前须补）；③ 生产 realm 跑服务间种子（生产上线时按矩阵操作）。工程坑：KC26 Admin URL 须含 /auth 前缀（--http-relative-path）；/client-scopes/{name} 端点不存在（列表匹配）；**audience mapper 缺 access.token.claim 不生效**（aud 恒为 account，须含该键）；内网直连取 token 时 iss 按网关 hostname 签发（冒烟须 EXPECTED_ISSUER）。G2G 跨批 dev 真实链路核验欠账集中清单：批次 2（已由本批关闭）、批次 3 评分 dev 部署同步、批次 4 边缘域 dev 部署、批次 5 DS 调度链 dev 核验——待用户裁决排期。
- 2026-10-05（dev 部署同步·G2G 欠账 A 组关账）：批次 3/4/5 真实链路核验完成——镜像 0.2.0-g2g-20261005 双组件上 dev（V22-V27 迁移 28 全绿）、门户 dist 热更、DS 补 8 个任务插件 jar；批次 3 评分标准真 PG 落库、批次 4 水位卡真实 Doris 数据（11,375/12,219 行）、批次 5 真实 DS 调度全链（预览 DS 引擎/t_ds_schedules 真实行/上下线/删除）（docs/validation/g2g-dev-deploy-sync-20261005.md，提交 b65a7b1）。**实抓两处真缺陷已修**：① V25 与 runner db.py 的 `DOUBLE` 类型（H2 容忍、真实 PG 拒绝——「本地全绿真实炸」家族，全仓已扫净无第三处）；② dev DS 无任何任务插件（部署债 8 周，DS 只当过探针；Maven Central 补 jar 修复）。新增延后候选：① DS 插件为容器内操作，compose 重建会丢（候选：compose 挂载卷或自建镜像，0.5 人日）；② DS 3.4.1 的 workflow-definition 单数路径与仓内客户端复数+兜底形态兼容但值得知悉（运行面无影响）。B 组三项（dev 切 ENFORCED/控制面→MPI OIDC client/生产 realm 种子）维持待用户裁决。
- 2026-10-05（治理板块 critique 修复轮·2026-10-05 评审收口）：impeccable 双代理评审（23/40，快照 .impeccable/critique/2026-10-05T05-25-10Z）五批修复全推 dev——**P0-1** 版本切换控件塌陷（.timelineDot 11px 误用作按钮 → .versionChip 32px + qa 可见尺寸锁）；**P0-2** dbt 全文日志污染人工字段（后端 ExecutorMessages 摘要进处理说明/事件 + 前端预填指纹过滤/遗留只读折叠/全文 details + 通用折叠头不透引擎横幅）；**P1-3** 驾驶舱口径（待办过滤 CLOSED+按 SLA 排序、逾期按 slaOverdueAt 判定并打标、排行取 impact 主题中文名、整行深链 ?issue=）；**P1-4** 子导航双高亮去重（+回归锁）；**P2** 枚举/时间戳中文化（标准/映射审计事件、敏感级、转换、执行器、asOf/createdAt）；**对比度/字号地板**（--muted #687c75→#5a6b64 画布 4.06→5.15 过 AA、全仓 <12px 归一含 <small> smaller 陷阱 max(0.85em,12px)、danger 标签 --red-deep 4.46→5.13）。dev 浏览器级检测器复跑：四页 164→13 findings，**低对比与小字号两类清零**（标准页 0）。测试：前端 30/30+双 qa+build、控制面 342/342；镜像 0.2.0-govfix-20261005 + dist 四次热更上 dev。剩余 13 处 P3 级不追：width 过渡动画 6（驾驶舱横幅/进度条）、映射页单列首屏 1（布局选择）、侧栏 2px 标记误报 1、质量页 7px 级滚动条溢出 4+挤padding 1（**同日 P3 收尾轮已全清，见 10-05 第四条**）。工程坑：CSS Modules 哈希类名使 DOM 探针 querySelector 全落空（用结构选择器）；IAB/Chrome 缓存 index.html 致旧资产名复现（检测脚本必须禁缓存/带戳）；<small> 继承 smaller 在 12-13px 父级下破 11px 地板。
- 2026-10-05（G2G B 组三项收口·认证统一余项全关）：用户裁决「完成 B 组三项」——**B2** 控制面→MPI 投影 OIDC 化（HttpMpiFactsClient 惰性 Bearer + mpi JWKS 直连旁路（H2「接线配方」落账）+ 种子第六 client + 冒烟 MPI 链；DISABLED 直连零变化，测试 339/339 + 62）；**B1** dev ENFORCED 整链窗口式验证后回退（PKCE 浏览器登录 + 三服务同开 + 六链冒烟 + 三负例 401 + 问数 ANSWERED + 质量推送 200/204 + MPI 双链；重开配方固化于 gate 文档）；**B3** 生产种子固化（production README 服务间链章节 + 全新 KC26 空跑彩排六链全绿 + 种子二跑零变更）（docs/validation/gate-g2g-b-group-auth-20261005.md）。**实抓四处真缺口全修**：① MPI client 缺租户 claims（mpi TenantScope 403）；② 门户直连 MPI 链用户 token 缺 aud=data-os-mpi（portal seed 补双 audience mapper）；③ dev 质量推送 token-uri 从未接线（compose 内网默认值）；④ 全新 realm 上 data-api registry 回链缺 aud=data-os（dev 靠 H2 手工遗产掩盖，种子强制装配）。**KC26 新坑**：partial `PUT /clients/{id}`（只带 secret）孤儿化 service account 用户并丢角色映射（H2「users PUT 整体替换」同族；运维设 secret 须管理台或读改写，README 已记）。工程事实：IAB/默认 headless Chrome 均无法绕 KC 网关自签证书（自驱 CDP + --ignore-certificate-errors 完成）；portal-dist bind mount 咬原 inode（热更须原位覆写，mv 换目录容器仍服务旧内容）；nginx 缓存容器 IP 第四次。新增延后候选：① dev 长期保持 ENFORCED 的姿势裁决（现 DISABLED，配方一段 env）；② 批量 secret 轮换的安全子命令（KC26 partial PUT 险，未立项）。
- 2026-10-05（P3 收尾轮·critique 检测器四页归零）：用户裁决「修复剩余 13 处 P3 级」——三视口（1440/1280/1920）×四页浏览器级检测器复跑 **0 findings**（前轮 164→13→0，本轮六类全修）：① 评分条 `transition: width` ×6 → `transform: scaleX()` + `transform-origin: 0 50%`（QualityScorePanel 内联 width 改 transform，行为保持：零分条 scaleX(0) 与原 width 0% 同视觉）；② `.attention` 侧边 3px 强调条（side-tab 判定）→ 四页统一 1px 全边框 `color-mix(amber 45%)`；③ **closed `<details>` 内 `pre` 在 Chrome 泄漏布局几何**（未绘制但保留矩形，冲破 workspace 底边致 flush 判定 + 参与文本计量）→ `.executorLog:not([open]) > pre { display:none }`；④ 质量页历史执行批次 UUID span 溢出盒 84px（ellipsis 不减 scrollWidth）→ `shortBatchId` 截断前 13 字符 + title 全值（+domain 单测，31/31）；⑤ 映射页 fqn 行/窄视口堆叠态 inspector 段落 line-length（宽÷(字号×0.5)>85 判定）→ `.panelHeader p`/`.evidenceBox p` `max-width: 40em`（恒等于 80 字符行当）；⑥ 映射页「单列首屏」实为**右列审计时间线 20 条 ≈198% 视口高**（左列详情仅 522px）→ 默认 6 条 + 「展开全部 N 条/收起」切换（切换状态随映射集切换重置）。全部修复先在浏览器内注入试跑、检测器当场复检后再落源码（迭代周期从「改→build→部署」缩到秒级）。
- 2026-10-05（治理板块复评收口·检测器四页归零后全量 critique）：用户「继续」触发复评验收——impeccable 双隔离子代理（A 盲评截图+源码 / B CLI 检测）+ 父侧浏览器 overlay，**24.5/40**（上轮 23，P0 2→0；低分集中在效率 #7=1.5 与一致性 #4=2）。**检测器三证归零**：B 组 CLI 9 文件 4 轮（含 --no-config 反配置压制复核 + 冒烟验证检测器本身有效）0 findings；浏览器 overlay 四页注入全部成功，控制台一致 No anti-patterns found；与 P3 轮三视口归零互证。用户裁决：**五条全修（P1×3+P2×2）+ 责任链 v1 认领证据栏 + 横幅收敛一行+折叠**。三单元推 main 并逐单元 dist 热更实测：**fba7873** 驾驶舱首屏叙事（待办表上提→排行|责任链 v1 卡并排（CTA 深链 ?issue= 实测直达）→评分→趋势；红色「责任链待接入」死告示删除；评分无带评分规则收一行空态）；**e3010d0** 标准/映射 Live 版补 GovernanceTabs（demo 包装页有、真实页从未有过——dev 实际服务的恰是 Live 版；约 5 行）+ 质量页默认选中第一条非 CLOSED（SLA 升序，全关闭才回落 items[0]）+ 已关闭态禁用按钮旁说明；**5b03bc0** 时间线语义（eventTone 四色：失败红/退回提醒药珀/闭环玉绿/中性灰，替代全绿点）+ 连续复检重试折叠（8 条→2 条：重试组可展开含逐条记录）+ 处理说明移入主列与动作同域 + 横幅一行（scope 全文进 details、稳态去 role=status 不再每次导航全文播报）+ PageHeader 假筛选 chips 去胶囊底色。**过程实抓两处回归当场修**（均为 closed-details 幽灵几何家族）：① Chrome 对 closed `<details>` 子元素保留布局矩形（未绘制但占几何）——本轮新增折叠件把横幅 scope（溢出 35px）与重试记录 p（溢出 271px/行长 156）带回复检，根修为全局 `details:not([open]) > *:not(summary) { display:none }`（globals.css，替换 P3 轮的 pre 专属规则；全仓 details 用法核对无依赖 closed 内容布局者）；② 质量页三栏在 ≤1440（覆盖 1366×768 主流笔记本）检辅栏内容 1174px 超 1.4vh 阈值（340px 窄栏文本换行过深）→ 检辅栏换行全宽（grid-column: 1/-1），可读性同步提升。panelHeader 补 8px 竖向 inset（窄视口标题折行贴 border-bottom）。**收口检测器矩阵复跑：三视口×四页 TOTAL 0**（本轮轨迹 0→21→3→1→0，全程检测器驱动）。测试：前端 33/33（+2 时间线语义用例）+ 双 qa + build，每单元独立提交。**未排期候选（本轮评审新增，待用户裁决）**：① 质量规则「删除」无确认对话框（P1 级，含停用图标语义反转）；② 复检自动轮询 nextPollAt（代码有字段未消费，Alex 人肉轮询）；③ 建规则资产选择器（fqn/数据元 id 手输）；④ 运行记录/资产选择器下拉、队列状态筛选与批量操作；⑤ 次要观察清单（时间线 span 时间倒序显示、latestRun 完整 UUID 与 shortBatchId 同页不一致、映射版本 chips 相同 checksum、formatDateTime 无年份、驾驶舱指标卡不可点、值域 pills 截断、「等待首个快照」黑话）。
- 2026-10-06（未排期候选清账·复评轮候选全处理）：用户裁决「处理未排期候选」——五单元推 main 逐单元热更实测：**583c2f4** 规则删除确认抽屉（共享 ConfirmDrawer 组件（弹窗=抽屉先例），danger 文案含规则详情/不可撤销/停用替代；E2E 实测：临时建 VAL_SET 规则→删除→取消保留→确认删除成功（React 受控输入必须原生 value setter + input 事件，直接赋值再派事件 React 状态不动）+ 标准/映射停用按钮 Trash2→Archive（停用可回退，垃圾桶是删除语义）+ 顺手修 drawerNotice 2px 左边条 side-tab 形（抽屉开着扫就会触发）；**73f900e** 复检自动轮询（nextPollAt 消费：非终态按 (runId, nextPollAt) 键调度延迟同步，钳 2-60s、同运行 12 次上限，实测复检后 attempt 1→2 全自动前进零点击）；**12f8527** 建规则资产选择器（OM 目录 fetchLineageSummary→schemas→catalog 出「库.表」datalist、命中资产带出列建议（缓存 per fqn）、发布标准 CODE 元素出值域引用选项；目录不可达静默降级手输）；**26b6092** 队列状态筛选（待闭环默认/已关闭/全部 + 计数）+ 批量提醒（ConfirmDrawer 信息态、逐条投递失败不阻断、部分失败如实播报；未在 dev 真发批量 webhook）；**a56ff1f** 次要观察 7 项（重试组 span 升序、latestRun 批次号 shortBatchId+title 同页一致、映射 chips checksum 收 tooltip、formatDateTime 跨年补年份、指标卡深链六卡全通（**API 实际标签「问题按时闭环率」与预想「按时间」差一字——映射键必须以实测标签为准**）、值域 pill 去 190px 截断、「等待首个快照」改「等待首次数据汇总」）。收口检测器矩阵三视口×四页 TOTAL 0。测试 34/34（+1 跨年用例）。**复评轮候选就此全部清账；新增观察归入常规迭代。**
- 2026-10-06（全站 layout 收敛·impeccable layout 全核心页面）：用户裁决「全部核心页面」做信息层级/一致性/对齐收敛——五组页面评审（约 90 条发现）+ 两波修复（共享样式地基 → 页面 TSX），全部落本地未提交：**节奏**（.content grid gap 24 单一收口、.pageBand 带条容器统一、MetricStrip 出血修复）；**控件**（按钮统一 Primitives 40px 默认 + 32px 密集档、Pages 双按钮体系对齐同规格、输入/搜索 40px、表格 48px 行高/40px 表头/14px 正文回归 §9）；**字号**（地板 12px 清零 10/10.5/11/12.5/17、大数字三档 30/24/16、宋体守 24–32）；**圆角**（控件 7/面板 10/图标盒 8）；**语义色**（琥珀只留风险：接入引导横幅/管理驾驶舱就绪态改中性变体 .attentionNeutral、发布台账去健康绿、serviceCard 顶条改图标色调、connectionNotice/technicalNotice 粗左边条改 1px 全边框）；**信息层级**（责任链移出窄栏全宽、同一事实多点重复收敛（已登记消费×4/FQN×2/数字×3）、引擎名清零（SeaTunnel/DolphinScheduler/Doris/PostgreSQL 业务面）、严重度英文码中文化、死引用 railActions 类补定义、drawerFields 工具条误用改 .toolbarRow）；**对齐**（17/15/14 等失刻度值全量归刻度、三栏顶缝 48px 统一、空态被 ranking 网格竖排修复）。DESIGN.md 回写四裁决（按钮两档/大数字三档/抽屉两档宽/节奏收口）。验证：tsc+vitest 34/34+双 qa+build 全绿、detect.mjs 仅剩 1 处误报（CSS 三角箭头几何）、1440×900 六页截图巡检。**新增延后候选**：① 字号地板（禁 <12px 与非整数）与间距刻度的 lint/qa 守卫（本轮为一次性收敛，无机制防回潮）；② TSX↔CSS Module 类名交叉检查入 qa（styles.railActions 死引用家族，CSS Modules 下静默 undefined）；③ IntegrationPages 窄屏容错区与 chatScroll 等残余失刻度值（22/26/28）下轮归刻度；④ SourceExplorer 连接登记 footer 按钮丢 busy 态细节（登记中…在表单内 hint，完全对等需 busy 态上报宿主）。
- 2026-10-06（890299f 部署 dev·浏览器检测器矩阵实抓回归补修）：用户重新拉取 890299f（上轮 layout 收敛）部署 dev——门禁全绿 + 流式 tar 清空重灌后，浏览器检测器三视口矩阵实抓 **4 处 edge-flush-cards 回归**（该轮 CLI detect 自检未触发此判定：宽表 `th` 带 surface-raised 不透明底色，横向滚动时贴 `.tableScroll` 剪裁缘；溢出来源质量评分表 52px、电子处方核心字段标准表 130px）。修复：`.tableScroll` 剪裁缘 8px 呼吸位 + 首列 cell 内边距补差 8px（文字仍与面板标题 16px 对齐；给 th 加 margin 会破 border-collapse 对齐，改内衬容器）——**6ec4d66 已推 main**，dev 重发 index-Bno743u5.js，矩阵三视口×四页 TOTAL 0；特性回归全过（责任链 v1 深链、队列筛选/批量提醒、时间线四色、横幅折叠、指标卡六卡深链、建规则 datalist 40 项）。无新增延后项；**教训归档：layout 重构合入后部署验收必须跑浏览器检测器全矩阵（三视口×含宽表页）**，CLI 自检与浏览器 overlay 判定面不同；用户侧重拉场景下，部署轮补修必须当场提交推送，否则下次 pull 即丢。
- 2026-10-07（治理门户 critique 修复轮·P0+P1+P2 全修）：**P0** 标准/映射 Live 四张裸 label 表单迁入 .formField 体系（契约长文案从 label 移入控件下 muted 提示行）；**P1** .listTools select 字号/颜色归队 + 版本对比下拉单版本时禁用、`.timelineBody > p` 选择器失配修复（列表态详情曾回落 16px）+ standardEventLabel 补 CREATED/DRAFT_UPDATED 中文口径（两域共享取中性「创建」）、血缘页内嵌资产选择器（无 ?asset= 时列目录同源清单，替代「缺少资产」死提示）+ 数据服务页补 GovernanceTabs（三分支一致）；**P2** 标准/映射清单行键盘可达（tabIndex+Enter/Space，焦点环复用 .clickableRow:focus-visible）+ 次要观察打包（.textButton 防竖排、.table td 省略号+title、日期统一 formatDateTime、SLA 事件说明裸 ISO 微秒串经 domain.formatInlineDateTimes 归一+单测、空态「新建服务」防折行、搜索框 min-width 240px）。验证：tsc+vitest 36/36+双 qa+build 全绿（本轮为本地源码修复，未推 dev）。**余项在案**：① 数据服务 KPI 与目录同屏矛盾根因=G25 已记录的 `GET /api/v1/data-services` 未走 TenantScope 解析（前端无租户上下文，硬编码 tenantId=default 会在生产 OIDC 重命名租户后 403；正路为后端 `DataApiAdminService.list` 一行补 resolve，待用户裁决是否在下一批次修）；② 质量评分规则表 slug 无中文名可显示（RuleScore 投影仅 ruleId/datasetId/score/passed，规则台账亦无 name 字段，需后端投影补名字段）；③ 非本轮可改文件残留的 toLocaleString 日期直出：AssetCatalogLive×3、AIDataDetailPage×2、AssistantGovernance×2。
- 2026-10-08（critique 三项在案余项清账）：① **数据服务 KPI vs 目录矛盾关闭**——`DataApiAdminService.list()` 补 `tenantScope.resolve()`（全类唯一遗漏方法，与同文件 create/publish/overview 同构），新增 `listWithoutTenantFallsBackToDefaultTenant` 回归用例；dev 实证 `GET /api/v1/data-services` 无 tenantId 返回 10 项（原 0），页面 KPI 与目录一致。② **评分规则 slug 人性化**——台账实查无名（两张表均无 name 字段，不虚构），RuleScore 投影补 `ruleType`/`targetColumn` 真实字段（静态 registry 规则为 null 如实回落），前端评分表显示「类型中文 · 目标列」slug 收 title；`QUALITY_RULE_TYPE_LABELS` 上提 controlPlane.ts 单一来源（QualityRulesAdmin 的 PARAM_LABELS 改别名复用）。③ **日期格式清零**——残留 toLocaleString ×7（AssetCatalogLive/AIDataDetailPage/AssistantGovernance）+ MpiReviewLive 操作历史 ISO 直出全部改 formatDateTime；顺带消毒审计事件「OM 术语投影」引擎缩写（后端透传，前端最小改写，后端原文未动）。验证：control-plane 344/344（+2）、门户 36/36 + 双 qa + build；dev 控制面切 0.2.0-govlive-20261008（镜像构建时间戳与 jar 核对一致）+ 门户 dist 热更，数据服务页与质量页浏览器实测无回归。
- 2026-10-14（antd v6 引入 + 试点迁移·用户批准计划）：组件库定为 **antd 6.6.6**（纯 CSS Variables 架构，原生支持 React 19）+ dayjs；新视觉方向「云峰中性」（用户裁决换全新方向，浅色 zinc 中性画布 + 青蓝 #0E7490 主色，DESIGN.md §12）落成 token 唯一来源 `prototype/src/theme.ts`（ConfigProvider zhCN + antd App 挂 main.tsx）。试点两页行为保持型迁移：**数据接入**（5 文件——任务表/字段清单/SQL 结果/前置机表 → antd Table 内建分页，7+2 自研 Drawer → antd Drawer（destroyOnHidden 保卸载语义），Button/StatusTag → Button/Tag，四套表单 → antd Form，JobStructuredForm 的 formId 宿主挂接保留）与**数据质量**（问题工作台 Tag/Button/批量提醒抽屉、规则管理 Table（原不分页故 pagination=false 保行为）/表单与删除确认抽屉；「确认不存在/提醒责任人/canRecheck/执行器输出折叠」等 qa 锁逐字保留，GovernanceTabs 留批量阶段）。验证：tsc + vitest 36/36 + 双 qa 锁 + build 全绿（qa 断言 0 条需迁移）。docs/agents/frontend.md 红线修订（组件来源 antd > 自研 ui/；antd 域 token 以 theme.ts 为准；过渡期 v1/v2 不混用同页）。**新增延后候选（不排期）**：① 剩余 15 页 antd 批量迁移（含 GovernanceTabs/CommandPalette/Toast-onNotice 统一 antd message、Primitives/Pager/Drawer 自研件下线节奏）；② 共享样式 Pages.module.css/IntegrationPages.module.css 中被 antd 接管规则的清尾（本轮按约定未动共享 CSS）；③ antd 引入后 bundle 触发 500kB chunk 告警（manualChunks/动态 import 未做）；④ JobScheduleDrawer 调度策略表单保留原生控件（time/datetime-local/cron 与 DS cron 编译逻辑耦合），是否迁 antd 留批量阶段评估。
- 2026-10-15（antd 批量迁移·收官）：剩余 14 页全部迁入 antd（10 组并行：管理驾驶舱×2、资产×4、治理驾驶舱+评分面板、标准/映射×4（versionChip/timelineDot/键盘可达锁全保）、MPI×2、数据服务+分析看板（Superset 嵌入区原样）、AI Data×2、问数×3（对话区原样）、运营+交付、平台运维），qa 断言零删除零迁移失败。共享件收尾：自研 `ui/Drawer`/`ConfirmDrawer` 全仓零引用删除；`Primitives` 保留 MetricStrip/Toast/Button/StatusTag（后两者仅供 DemoDataBoundary/RuntimeStatusBanner 域组件）；`Pager` 保留用于非表格列表分页（7 处 rail/队列）；共享 CSS 死规则清尾（Pages 22 类、IntegrationPages 5 类，qa 锁类核查在案）。验证：tsc + vitest 36/36 + 双 qa + build 全绿。**前日备忘「剩余 15 页批量迁移」就此关闭**；仍在案的同族余项：① Toast/onNotice prop-drilling 统一 antd message（App.tsx 全局 plumbing，未动）；② GovernanceTabs/CommandPalette 保持自研（qa 锁 + 无 antd 对应物）；③ bundle 拆包（1.5MB / 479KB gzip，manualChunks 未做）；④ MpiReviewLive 黄金人抽屉关闭按钮 aria-label 为 antd 内建英文 "Close"（如需中文须在共享层定制 closeIcon）。
- 2026-10-15（antd 迁移后 UI 自查修复轮）：浏览器全页走查（桌面浏览器 1440×900，16 页 + 抽屉/空态/chips/对话区交互实测）零 P0；修复 P1×2+P2×3 并部署 dev——① 运营中心/管理驾驶舱页头与表格裸 ISO 时间戳（含纳秒）统一 formatDateTime（根修一：`formatDateTime` 纳秒截断到毫秒再解析；根修二：`timestampPlaceholder` 只对 ISO 形态再格式化，防「09-21 12:52」被 Date 误解析为 2001 年——已浏览器实证回归）；② 运营中心跨域待办表与管理驾驶舱优先处理表列宽断字（严重度/类型/来源/更新时间给 width + nowrap）；③ 数据标准详情数据元表「必填/敏感级别」表头断字、标准映射「源字段」表头断字（补 width）；④ 前置机水位卡近 7 天全零时改显「近 7 天无入仓记录」（原为空白/地板高度假柱）；⑤ globals.css v1 令牌值整体重映射 v2 色板（令牌名不动、值换青蓝/中性系），全局 shell（侧栏/页头/横幅/责任链/趋势图）与 antd 内容区视觉统一。验证：tsc + vitest 36/36 + 双 qa + build 全绿；dev 产物四轮热更（index-CWUR_AW9.js 终态）。未提交 git，待用户验证。
- 2026-10-15（redesign 技能审计收口轮）：用户触发 redesign-existing-projects 技能——六维设计审计（排版/色彩/布局/交互/代码质量/图标，explore 子代理全仓扫描）结论为基线健康，问题集中在 v1 色相残留。16 项定向修复全做并部署 dev：**A 入口**（移除无人使用的 Noto Serif SC 加载约 200KB、theme-color 过期色值更正、补 SVG favicon、--font-number 补 Windows 回退 Segoe UI/Roboto Condensed）；**B 色相统一**（v1 苔绿 rgba(46,118,105,*) 20 处→青蓝 rgba(14,116,144,*)、v1 深绿灰 rgba 族 12 处→zinc rgba(31,41,55,*)、平台运维告警条 v1 红/琥珀 rgba→v2、sqlPanel 深色块 #1f2b28→#1b2430 入 zinc 族、GovernanceTabs active 指示器归 --selection-mark、AppShell #1c2422 四处→var(--ink)）；**C 排版**（plannedLabel 10px 与登录脚注 11px 归 12px 地板、两处 font-weight:650 非标准值→600、侧栏图标 strokeWidth 1.5/1.65/1.7 三档统一 1.7）；**D 交互**（MetricStrip 可点卡片补 :active 按压、CommandPalette 选中项补 transition 消键盘瞬变、Toast 补退出动画（自动关闭 timer 从 App.tsx 移入组件以播完再卸载）、5 张接 apiState 的 antd Table 启用内建 loading）；**E 质量**（6 处抽屉标题内联样式抽 Pages.module.css 的 .drawerTitleText、死令牌 --shadow/--jade-deep/--ink-muted 清理）。明确不做：不换字体族（Noto Sans SC 中文正确解）、不抬 12px 正文地板、不动 pageFlow/apiStatus 顶距（有结构注释）、不换图标库/侧栏结构。验证：tsc + vitest 36/36 + 双 qa + build 全绿；dev 浏览器复核质量/数据服务页视觉统一。审计存留观察（不追）：antd Table 部分页面行高随内容两行撑高（内容驱动，非 token 失效）；数据服务页详情区 Table 无独立 loading 态变量可接（匿名 useApiResource）。
- 2026-11-17（原型 v0.2 对齐审核修复轮）：全量视觉对齐审核后修复 8 项缺口——路由级脏退出守卫（useBlocker 拦侧栏/页签/浏览器返回，三编辑器接入，问数编辑器此前无守卫）、侧栏患者主索引待复核徽标、采集任务勾选列+批量启用/暂停（逐个单任务合同+Confirm）、资产导出目录 CSV（当前过滤口径）、数据源 Dialog 标题统一、placeholder 色值对齐、采集摘要第 4 卡改「最近 24h 失败」（docs/validation/design-alignment-fixes-20261117.md）。**明确不做并记录裁定**：侧栏「工作区选择器」——后端仅 institution_id 作用域键、无机构名称注册表、OIDC token 无组织 claim，实现即造样例（违反「不补样例」红线）；多工作区落地须先建机构注册表 + OIDC 组织 claim（后端事务，届时前端再接）。测试坑：qa/mock-control-plane 为内存有状态，browser-smoke --flows 复跑前须重启 mock（fe5 发布流会撞已发布态）。
- 2026-11-24（门户改造为 coss ui）：有 coss 对应物的组件全部直接改用 coss 组件，手写组件层与旧快照退役；顺带修复结构化采集表单不随表单状态重渲染的存量缺陷（`useStore` 订阅 + 2 例回归）。30 文件 / 122 例、双 QA、58 项路由检查与 fe2–fe6 全过；分支 `feat/portal-coss-ui` 未推送（docs/validation/portal-coss-ui-20261123.md）。新增延后候选六项（体积、工具链审计告警、coss 英文辅助文本、归档无确认、Fact 重复、芯片 title）。
- 2026-11-25（门户改造为 coss ui · 收口补记）：代码提交增至 23 个，仍未推送。`00a0246` 修复控制面不可达时平台运维页整页崩溃（迁移脚本把 hook 提到了提前返回之后）与面包屑 `<li>` 嵌套，新增 `qa/api-down-smoke.mjs` 锁定接口不可达路径；`7e57707` 整理导入块。新增延后候选两项：⑦ 不可用状态缺 h1 的两页（3 路由）；⑧ `executorLabel` 不认识后端合法值 `DBT`，配成该值时引擎名直出。同日收口补充：`c87e633` 修掉侧栏热区的英文悬停提示（coss 自带 `title`），`7dd9fb6` 让 `browser-smoke` 通过时列出各段断言数；更正 11-24 的候选 ③（见上）。
- 2026-11-25（三项裁决落地）：用户指示「完成这三项」。分支首次推送到 `origin`（未合并）；`5b3b375` 修执行器名直出；`9546c04` 八处主从列表选中项改用 coss `SidebarMenuButton`；`766753d` 断点实测为 800px、接受并加锁（路由矩阵 87 项 + 窄屏断点 6 项）；`f99bd38` 首屏闭包 JS 288 → 220 KB、命令面板按需加载、预算锁 `qa/bundle-budget.mjs` 并接入 CI。关闭候选 ①⑧ 与 11-24 的两条待裁决；全部 JS 合计 489 KB（`main` 353 KB）为功能成本，略高于优化前。
- 2026-11-25（合并）：用户指示「合并到 main」。合并前按 CI 口径复核生产依赖审计（0 漏洞）与 `npm ci`；`feat/portal-coss-ui` 以合并提交并入 `main` 并推送。CI 只在推 `main` 时触发，体积预算检查（`qa/bundle-budget.mjs`）在这次首跑。
- 2026-11-26（dev 部署 coss ui 改造轮）：用户指示部署 dev。仅静态包替换（`f8284f0`，56 文件），服务端不动；三处 hash 一致、部署守卫与体积预算全过、dev 真实 ID 矩阵 95 项断言过（唯一失败项为存量缺 h1 两页之一，dev 全源无活连接所致）。磁盘 95% 挂账销账（现 4%）。`browser-smoke` 新增 `--settle`（默认 600ms 不变，已验证 mock 模式无回归）。
- 2026-12-04（AGENTS.md 渐进式披露再审计）：对 `dbd9113` 的渐进式结构再审计，四个矛盾/缺口经裁决均取推荐项并落盘（演示开关口径按代码事实统一、命令以根为唯一来源、DESIGN.md 现行条款指引写在 frontend.md 入口、根命令补 platformctl 契约与三服务无 CI 说明）；纠正 `services.md` 租约键名并补两服务文档指针，`browser-smoke.mjs` 头部用法注释补齐（12-02 审计遗留项全部关闭）。根命令最终形态实跑五项全绿；实抓本机 quality-runner `.venv` 悬空（Homebrew python@3.13 被移除），两服务测试命令本机 127，/tmp 3.12 环境实测 53/74 通过。新增候选两项见文首同日条目。
- 2026-12-04（镜像系统层 CVE · 已修）：推送后 CI 运行 47365139096 因 Trivy 新报 9 个 HIGH 失败（alpine 3.24.4 的 busybox / openssl），与推送内容无关；经用户裁决两个镜像都修——control-plane 与 mpi-service 的 Dockerfile 加 `apk upgrade --no-cache` 层，本机同版本 trivy 系统层实测 9 → 0。详见文首同日条目。
- 2026-12-05（智能体指令文本审计 + 盲法消融）：按用户要求盘点全部面向智能体的文本并尽量换成可执行检查——`scripts/verify.sh` 与契约测试取代根文件的内联命令块，`qa/agent-invariants.mjs` 与两份架构边界测试承接 `docs/agents/` 的规则，CI 补三个服务的测试作业；随后做预登记的盲法消融（18 次隔离运行，A 完整 / B 仅领域 / C 仅最简根各 3 次，自动化 60 + 双模型盲评 40），三个单元均未过「中位数高出 2 分」门槛，`AGENTS.md` 收敛到 1,038 B、`docs/agents/` 三份删除、`DESIGN.md` 归档拆分。用户同日裁决：提交、移除四件 Kiro 历史日志、不保留前端领域文档。
- 2026-12-05（工具态清理）：按用户指示删除仓库根目录未跟踪的 `.impeccable/`（2026-10-05 治理板块两轮 critique 的原始快照，共 2 个文件约 16 KB；发现项当时已全部修复，结论见上文 10-05 两条变更记录）；`.gitignore` 的忽略规则从 `prototype/.impeccable/` 改为任意层级的 `.impeccable/`，技能从根目录运行时不再显示为未跟踪。
- 2026-12-09（文档同步审计 · 7 天窗口）：窗口内 8 个提交（12-04 至 12-05 的 `34a5c8a` 至 `54c20fc`）逐项对照代码、配置、CI 与文档，两项高置信差异当日修复。① `MpiReviewController` 的 `/candidates` 补端点契约注释（`q` 服务端搜索、`status` 缺省 OPEN、`page`/`size` 缺省 1/20 与夹取范围）：`05aa7d1` 把这份契约写进 `docs/agents/services.md`，次日 `c0bdc67` 随消融删掉了该文件；搜索语义本身一直在 `MpiReviewQueryService` 的注释与 `MpiReviewApiTests` 里，缺的只是端点一层。② `docs/release-readiness-audit-20260806.md` 状态说明里指向 `tasks/todo.md` 的依据改为生产 README 与本备忘，并注明该日志已移除——`f522122` 删文件时只清了根 README 的文档地图，漏了正文里的这条。其余变更（`AGENTS.md` 与 `scripts/verify.sh` 的目标集、CI 三个新作业、`browser-smoke` 旗标、`DESIGN.md` 节号引用、两个镜像的 Dockerfile）核对自洽。教训：往一份文档里写修复之前先看它自己是否在删改窗口内；删除文档时除了文档地图，还要搜正文里把它当依据的活指针。
- 2026-12-09（dev compose 的 mpi-service 构建块 · 已修）：`deploy/dev/docker-compose.yml` 里 mpi-service 的 `build:` 块上下文是仓库根（与本文件其余五个块一致），但它的 Dockerfile 复制的是服务相对的 `target/…jar`，按该块构建必然失败（`docker compose build mpi-service`：`/target/data-os-mpi-service-0.1.0-SNAPSHOT.jar: not found`）。改为 `context: ../../services/mpi-service` + `dockerfile: Dockerfile`，与 CI 的构建方式一致；Dockerfile 不动，保持与 control-plane 的 Dockerfile 同构。经 compose 实跑对照（退出码 1 → 0），产出的镜像与 CI 命令构建的逐层一致（只多 Compose 自己打的三个镜像标签）；构建前须先 `mvn package`，已在块上方注明。仓库内没有脚本调用这条构建路径，CI 也不校验 `build:` 块，所以此前没有任何门禁会暴露它；dev 侧实际如何产出 mpi 镜像未核实。候选（不排期）：给六个 `build:` 块加一道「Dockerfile 的 COPY 源须在上下文下可解析」的静态校验。
- 2026-12-09（mpi-service 镜像纳入 CI 扫描）：按用户指示把 CI 的 `mpi-service` 作业扩成与 control-plane 作业同构的五段（测试、打包、镜像构建、Trivy 门禁、SBOM），mpi 镜像的依赖层自此进入 CI 扫描。本机验证做到镜像为止；Trivy 与 SBOM 两步因本机拉不下 Trivy（Docker Hub 与 ghcr.io 同一层中途断连）未能在本机复现。推送后首跑（运行 48338475605）九作业全绿，Trivy 对系统层与依赖层各报 0 项，SBOM 已上传。详见文首同日条目。
