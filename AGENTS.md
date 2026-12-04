# data-os（医数中枢）

医疗数据采集、治理、运营的统一门户。**改代码前先读 [CONTEXT.md](CONTEXT.md)**——领域词汇表（外部运行、通知发件箱、质量引擎、运行模式、患者主索引），评审与设计讨论以其术语为准。

六个子工程：`prototype/`（React 19 + Vite 门户）、`services/control-plane/`（Java 21 / Spring Boot，Maven）、`services/mpi-service/`（Java 21 / Spring Boot，患者主索引独立服务）、`services/quality-runner/`（Python 3.12 / FastAPI + dbt）、`services/ai-ready-service/`（Python 3.12 / FastAPI，AI Ready 评估引擎；声明仓库在根 `ai-ready/`）、`services/data-api/`（Python 3.12 / FastAPI，ToB 数据 API 网关）。部署覆盖在 `deploy/`，架构与验收文档在 `docs/`。

## 项目阶段与工作重心

当前阶段：**生产化收口与功能迭代并行**（2026-09-03 经用户裁决自「线上内测与功能快速迭代」切换；依据与批次规划见 [docs/production-hardening-batch-plan-20260903.md](docs/production-hardening-batch-plan-20260903.md)）。核心职责：快速开发整套系统工作流程、打通基础功能与运行链路、完善算法效果、完善 ToB 端 API 接口、把以上能力部署到线上内测环境，并**按批次规划执行生产化收口**（H1–H5）。

**纪律（同等约束级）：**

- 生产化批次（H1–H5）的**启动与顺序由用户逐批次明示**；批次内工作以 gate 验收文档收口；
- 批次间歇期继续功能迭代（G 系列），两条线不混在同一提交；
- 未入批次的事项（新发现的深度测试、安全扫描、生产加固）仍记入
  [下一阶段备忘](docs/deferred-hardening-backlog.md)，不自行排期（用户明示除外）。
  **每次完成对话的工作后更新该备忘**（新增条目 / 状态变化）；
- 批次执行中发现范围需扩大时，先回备忘账与规划文档补记，再扩。

## 命令

测试与验收命令以本节为唯一来源，其他文档只指向这里。每条命令都从仓库根目录执行（括号是子 shell，不改变当前目录）：

```bash
# Java（control-plane / mpi-service）：默认 JDK 是 8，必须显式指 JDK 21，否则报「无效的目标发行版: 21」
(cd services/control-plane && JAVA_HOME=$(/usr/libexec/java_home -v 21) mvn test)
(cd services/mpi-service && JAVA_HOME=$(/usr/libexec/java_home -v 21) mvn test)

# Python：测试用项目内 .venv（pytest / pytest-asyncio / sqlalchemy / PyYAML）
(cd services/quality-runner && .venv/bin/python -m pytest tests/ -q)

# ai-ready-service 与声明仓库共用 quality-runner 的 .venv（fastapi/httpx/PyYAML）
(cd services/ai-ready-service && ../quality-runner/.venv/bin/python -m pytest tests -q)

# data-api（ToB 数据 API 网关）用自身 .venv（fastapi/httpx/pymysql/boto3）
(cd services/data-api && .venv/bin/python -m pytest tests -q)

# 部署脚本契约：platformctl 运维事实，无外部依赖
bash deploy/production/tests/platformctl-operational-facts-test.sh

# 前端：在 prototype/ 下跑（qa 脚本内部按 .. 解析路径）
# bundle-budget 读上一步 dist/ 卡首屏闭包与合计体积上限，与 CI 的硬门同款，本地链不可省
(cd prototype && npx tsc -b && npx vitest run \
  && node qa/mock-audit.mjs && node qa/portal-interactions-smoke.mjs && npm run build \
  && node qa/bundle-budget.mjs)
```

CI 的测试作业只覆盖 control-plane、quality-runner、门户与部署清单；**mpi-service / ai-ready-service / data-api 的测试没有 CI 作业**，上面的本地命令是唯一一道门，提交前必跑。

## 语言约定

- 业务文案与 UI 用中文；提交信息用英文（与 git 历史一致）。
- 代码注释：新文件用中文；修改存量英文注释的类时跟随周围英文风格，不强制重写。

## 验收门槛

- 行为保持型重构：既有测试**零修改全绿**（HTTP 面 / API 行为不变）；新功能须带可运行的验证。

按需阅读：

- [架构边界](docs/agents/architecture.md) — 唯一状态机、单一来源清单、仓储拆分；动 `run/` 或做跨栈抽象前必读
- [后端服务](docs/agents/services.md) — 控制面、质量执行器、患者主索引、AI Ready 评估引擎与数据 API 网关的测试注意点、跨服务契约与红线
- [门户前端](docs/agents/frontend.md) — coss ui 组件层（`components/ui` 原样、`components/app` 自有件）、令牌桥与无 preflight 补丁、演示数据边界、qa 锁规则
