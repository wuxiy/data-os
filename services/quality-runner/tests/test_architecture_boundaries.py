"""架构边界测试：锁定 RuleEngine / ProcessSupervisor 与编排层的职责隔离。

将原 docs/agents/architecture.md 中「dbt 专属知识不得上移到编排/监督层」的文字约定
转化为可执行的 AST 检查，避免后续修改无意打破可替换引擎的接缝。
"""

from __future__ import annotations

import ast
from pathlib import Path

APP_DIR = Path(__file__).resolve().parents[1] / "app"

FORBIDDEN_DBT_TOKENS = ("run_results.json", "--store-failures", "__dbt_tmp", "dbt_binary")


def _non_docstring_string_literals(path: Path) -> list[str]:
    tree = ast.parse(path.read_text(encoding="utf-8"))
    docstring_nodes: set[int] = set()
    for node in ast.walk(tree):
        if isinstance(node, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)):
            if (
                node.body
                and isinstance(node.body[0], ast.Expr)
                and isinstance(node.body[0].value, ast.Constant)
                and isinstance(node.body[0].value.value, str)
            ):
                docstring_nodes.add(id(node.body[0].value))
    return [
        node.value
        for node in ast.walk(tree)
        if isinstance(node, ast.Constant)
        and isinstance(node.value, str)
        and id(node) not in docstring_nodes
    ]


def test_runner_and_supervisor_do_not_leak_dbt_knowledge() -> None:
    """runner.py 与 supervisor.py 不得直接构造 dbt 命令或解析 dbt 产物。"""
    for filename in ("runner.py", "supervisor.py"):
        path = APP_DIR / filename
        source = path.read_text(encoding="utf-8")
        literals = _non_docstring_string_literals(path)
        for token in FORBIDDEN_DBT_TOKENS:
            assert all(token not in lit for lit in literals), (
                f"{filename} 不得包含 dbt 专属字面量 {token!r}（应留在 engines.py / evidence.py）"
            )
        tree = ast.parse(source)
        for node in ast.walk(tree):
            if isinstance(node, ast.ImportFrom) and node.module in ("evidence", "rulegen"):
                raise AssertionError(f"{filename} 不得直接依赖 dbt 专属模块 {node.module}")
