#!/usr/bin/env bash
# scripts/verify.sh 的契约测试：--print 必须覆盖全部子工程与 CI 硬门，
# 且在没有 JDK 21 的机器（如 CI 的清单校验作业）上也能打印，未知目标必须在执行前报错。
set -euo pipefail

cd "$(dirname "$0")/../.."

bash -n scripts/verify.sh

out="$(JAVA_HOME=/nonexistent-jdk bash scripts/verify.sh --print)"

for needle in \
  'services/control-plane' 'mvn test' \
  'services/mpi-service' \
  'services/quality-runner' '.venv/bin/python -m pytest tests/ -q' \
  'services/ai-ready-service' '../quality-runner/.venv/bin/python -m pytest tests -q' \
  'services/data-api' \
  'deploy/production/tests/platformctl-operational-facts-test.sh' \
  'npx tsc -b' 'npx vitest run' 'qa/mock-audit.mjs' 'qa/agent-invariants.mjs' \
  'qa/portal-interactions-smoke.mjs' 'npm run build' 'qa/bundle-budget.mjs'
do
  if ! grep -qF -- "$needle" <<<"$out"; then
    echo "verify.sh --print 缺少：$needle" >&2
    exit 1
  fi
done

# Java 命令必须自带 JDK 21 解析，不依赖调用方环境（默认 JDK 是 8 时会报「无效的目标发行版: 21」）。
if ! grep -q 'env JAVA_HOME=.* mvn test' <<<"$out"; then
  echo "verify.sh 的 Java 目标必须显式指定 JAVA_HOME" >&2
  exit 1
fi
if ! grep -q 'java_home -v 21' scripts/verify.sh; then
  echo "verify.sh 必须包含 JDK 21 的解析逻辑" >&2
  exit 1
fi

# 单目标与全量打印的条目数必须自洽：all = 各目标之和。
count_lines() { grep -c '^(cd ' <<<"$1" || true; }
all_count="$(count_lines "$(bash scripts/verify.sh --print)")"
sum=0
for target in control-plane mpi-service quality-runner ai-ready-service data-api deploy portal; do
  one="$(count_lines "$(bash scripts/verify.sh --print "$target")")"
  if [[ "$one" -eq 0 ]]; then
    echo "verify.sh --print $target 没有输出任何命令" >&2
    exit 1
  fi
  sum=$((sum + one))
done
if [[ "$all_count" -ne "$sum" ]]; then
  echo "verify.sh --print all 的命令数（$all_count）与各目标之和（$sum）不一致" >&2
  exit 1
fi

if bash scripts/verify.sh --print deploy no-such-target >/dev/null 2>&1; then
  echo "verify.sh 对未知目标必须报错" >&2
  exit 1
fi

echo "verify script contract passed: $all_count checks across 7 targets"
