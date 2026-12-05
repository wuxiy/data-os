# data-os（医数中枢）

医疗数据采集、治理、运营的统一门户。六个子工程：`prototype/`（React 19 + Vite 门户）；`services/` 下的 control-plane、mpi-service（Java 21 / Spring Boot）与 quality-runner、ai-ready-service、data-api（Python 3.12 / FastAPI）。

## 交付前必跑

    scripts/verify.sh [control-plane|mpi-service|quality-runner|ai-ready-service|data-api|deploy|portal]

按改动面选目标，全绿才算完成；脚本已处理 JDK 21，不要用默认 JDK 直接跑 Maven。行为保持型重构不改既有测试；新功能带可运行的验证。

## 约定

- 业务文案与 UI 用中文；提交信息用英文。代码注释：新文件中文，存量英文注释的文件跟随英文。
- 生产化批次（H1–H5）由用户逐批次明示启动；批内工作以 gate 验收文档收口，与功能迭代不混在同一提交。未入批次的安全/加固/深度测试事项记入 `docs/deferred-hardening-backlog.md`，不自行排期；每次收尾更新该备忘。
