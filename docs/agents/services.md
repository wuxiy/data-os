# 后端服务

五个后端服务（两个 Java、三个 Python）的测试注意点与跨服务契约。测试命令以根 [AGENTS.md](../../AGENTS.md)「命令」为唯一来源，这里不重复。

## 控制面（Java 21 / Spring Boot / Maven）

- 集成测试 `ControlPlaneApiTest` 跑在 H2（PostgreSQL 模式）+ Flyway 上——近似而非等价；改 SQL 方言敏感的语句后，如可行应在真实 PostgreSQL 上复核。
- 生产启动校验 `RuntimeConfigurationValidator` 是**运维启动清单**（阻断 DEMO 配置与弱密钥）；「是否配置好」的运行时判定归执行器 adapter，不要塞进它。

## 质量执行器（Python 3.12 / FastAPI + dbt）

- `.venv` 只装测试最小依赖，非完整运行时。
- 跨服务契约见 [docs/quality-runner.md](../quality-runner.md)：**批次号 == runId == Idempotency-Key**；两侧租约（执行器 `QUALITY_RUNNER_STALE_RUN_SECONDS` 与控制面 `data-os.quality.submit-lease-ms`）需协同调参——只调一侧会打开重复执行窗口。
- 新增质量规则：`rules.yml` 登记（selector 与 dbt 测试 name 同名互绑）+ dbt 测试 + 证据展示契约（kind/column/列脱敏策略；值域与外键目标只在 dbt 测试里声明一次，详见该文档「注册规则」一节）。

## 患者主索引（Java 21 / Spring Boot / Maven，独立服务）

- 域术语见 [CONTEXT.md](../../CONTEXT.md)「患者主索引」。
- 复核工作台契约（`MpiReviewController`，门户经 `/api/v1/mpi/` 直路由，不经控制面 BFF）：
  - `GET /candidates`：`status` 状态过滤 + `q` **服务端关键词搜索**（姓名/卡号/规则编号，在双侧身份与匹配结果上过滤）+ `page`/`size` 分页（默认 1/20，`size` 上限 100）。门户候选列表的搜索框走 `q` 服务端搜索（`mpiApi.ts`），不在前端过滤整表。
  - `GET /matches/{pairId}/explain`：命中规则与逐字段证据。
  - `POST /links/{taskId}/decision`：人工决策（同人并人 / 不同人终态否决）。

## AI Ready 评估引擎（Python 3.12 / FastAPI）

- 没有独立的 `.venv`，与声明仓库（根 `ai-ready/`）共用 quality-runner 的。
- 方案与契约见 [docs/architecture/ai-ready-data.md](../architecture/ai-ready-data.md)，术语见 CONTEXT.md「AI Ready Data」。

## 数据 API 网关（Python 3.12 / FastAPI）

- 方案见 [docs/tob-data-api-g13-review-and-plan-20260827.md](../tob-data-api-g13-review-and-plan-20260827.md)，生产化验收见 [docs/validation/gate-data-api-h3-20260905.md](../validation/gate-data-api-h3-20260905.md)；合同事件语义见 CONTEXT.md「数据合同」。
