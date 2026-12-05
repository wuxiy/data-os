#!/usr/bin/env bash
# 仓库统一验证入口：AGENTS.md 与各文档只指向这里，不再各自抄写测试命令。
#
# 用法：scripts/verify.sh [--print] [目标...]
#   目标：control-plane | mpi-service | quality-runner | ai-ready-service | data-api | deploy | portal | all
#   缺省为 all。--print 只打印将要执行的命令（供契约测试使用），不执行任何检查。
set -euo pipefail

cd "$(dirname "$0")/.."

print_only=false
if [[ "${1:-}" == "--print" ]]; then
  print_only=true
  shift
fi

usage() {
  echo "用法：scripts/verify.sh [--print] [control-plane|mpi-service|quality-runner|ai-ready-service|data-api|deploy|portal|all]" >&2
}

all_targets=(control-plane mpi-service quality-runner ai-ready-service data-api deploy portal)
targets=("$@")
if [[ ${#targets[@]} -eq 0 ]]; then
  targets=(all)
fi
for target in "${targets[@]}"; do
  if [[ "$target" != all ]] && ! printf '%s\n' "${all_targets[@]}" | grep -qxF -- "$target"; then
    echo "未知目标：$target" >&2
    usage
    exit 2
  fi
done

# Java 子工程要求 JDK 21。本机默认 JDK 可能是 8，直接跑会报「无效的目标发行版: 21」；
# 只有当前 JAVA_HOME 不是 21 时才经 macOS java_home 解析，解析不到则保持原值让 Maven 自己报错。
java_home_21() {
  if [[ -n "${JAVA_HOME:-}" && -x "${JAVA_HOME}/bin/java" ]] \
    && "${JAVA_HOME}/bin/java" -version 2>&1 | head -n 1 | grep -q '"21\.'; then
    printf '%s' "${JAVA_HOME}"
    return
  fi
  if [[ -x /usr/libexec/java_home ]]; then
    /usr/libexec/java_home -v 21 2>/dev/null || true
    return
  fi
  printf '%s' "${JAVA_HOME:-}"
}
JAVA21_HOME="$(java_home_21)"

run() {
  # run <标签> <相对目录> <命令...>
  local label="$1" dir="$2"
  shift 2
  if [[ "$print_only" == true ]]; then
    printf '(cd %s && %s)\n' "$dir" "$*"
    return
  fi
  echo "==> $label"
  (
    cd "$dir"
    "$@"
  )
}

verify_control_plane() {
  run "控制面测试" services/control-plane env "JAVA_HOME=${JAVA21_HOME}" mvn test
}

verify_mpi_service() {
  run "患者主索引服务测试" services/mpi-service env "JAVA_HOME=${JAVA21_HOME}" mvn test
}

verify_quality_runner() {
  run "质量执行器测试" services/quality-runner .venv/bin/python -m pytest tests/ -q
}

verify_ai_ready_service() {
  run "AI Ready 评估引擎测试（与声明仓库共用 quality-runner 的 .venv）" services/ai-ready-service \
    ../quality-runner/.venv/bin/python -m pytest tests -q
}

verify_data_api() {
  run "数据 API 网关测试" services/data-api .venv/bin/python -m pytest tests -q
}

verify_deploy() {
  run "部署脚本契约（platformctl 运维事实）" . bash deploy/production/tests/platformctl-operational-facts-test.sh
}

verify_portal() {
  # 与 CI 门户作业同一组硬门；bundle-budget 读上一步的 dist/，顺序不可调。
  run "门户类型检查" prototype npx tsc -b
  run "门户单元测试" prototype npx vitest run
  run "门户 mock 边界" prototype node qa/mock-audit.mjs
  run "门户工程不变量" prototype node qa/agent-invariants.mjs
  run "门户交互锁" prototype node qa/portal-interactions-smoke.mjs
  run "门户生产构建" prototype npm run build
  run "门户体积预算" prototype node qa/bundle-budget.mjs
}

for target in "${targets[@]}"; do
  if [[ "$target" == all ]]; then
    for each in "${all_targets[@]}"; do
      "verify_${each//-/_}"
    done
  else
    "verify_${target//-/_}"
  fi
done

if [[ "$print_only" == true ]]; then
  exit 0
fi
echo "验证通过：${targets[*]}"
