#!/usr/bin/env bash
# 局域网互动抽奖系统全栈发布验收与打包脚本
# 依次执行：前端构建与首屏体积预算校验 -> 后端全量测试 -> PyInstaller 边车打包 -> Tauri 正式安装包构建（支持 --check-only 快速预检）
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CHECK_ONLY=false

for arg in "$@"; do
  case "${arg}" in
    --check-only)
      CHECK_ONLY=true
      ;;
    -h|--help)
      echo "用法: bash scripts/build-release.sh [--check-only]"
      echo "  默认模式：构建前端、运行全量测试、打包 PyInstaller Sidecar 并调用 Tauri 生成安装包"
      echo "  --check-only：最后一步仅执行 cargo check --release 进行快速编译预检"
      exit 0
      ;;
    *)
      echo "[错误] 未知参数：${arg}（支持 --check-only / --help）" >&2
      exit 1
      ;;
  esac
done

# 自动检测 pytest 路径（兼容 macOS/Linux 虚拟环境、Windows Git Bash 虚拟环境与全局 PATH）
detect_pytest_bin() {
  if [[ -x "${ROOT_DIR}/.venv/bin/pytest" ]]; then
    echo "${ROOT_DIR}/.venv/bin/pytest"
  elif [[ -x "${ROOT_DIR}/.venv/Scripts/pytest.exe" ]]; then
    echo "${ROOT_DIR}/.venv/Scripts/pytest.exe"
  elif command -v pytest >/dev/null 2>&1; then
    command -v pytest
  else
    return 1
  fi
}

PYTEST_BIN="$(detect_pytest_bin || true)"
if [[ -z "${PYTEST_BIN}" ]]; then
  echo "[错误] 未找到 pytest（已检查 .venv/bin/pytest、.venv/Scripts/pytest.exe 与系统 PATH）。" >&2
  exit 1
fi

echo "============================================================"
echo "[1/4] 前端生产构建与 <120KB 首屏预算校验 (frontend)"
echo "============================================================"
(
  cd "${ROOT_DIR}/frontend"
  pnpm build
  pnpm test
)

echo "============================================================"
echo "[2/4] 后端全量回归测试 (backend · ${PYTEST_BIN})"
echo "============================================================"
(
  cd "${ROOT_DIR}/backend"
  "${PYTEST_BIN}" -v
)

echo "============================================================"
echo "[3/4] PyInstaller 单文件 Sidecar 边车打包 (scripts/build-sidecar.sh)"
echo "============================================================"
"${ROOT_DIR}/scripts/build-sidecar.sh"

if [[ "${CHECK_ONLY}" == "true" ]]; then
  echo "============================================================"
  echo "[4/4] Tauri v2 桌面容器 Release 快速预检 (--check-only)"
  echo "============================================================"
  (
    cd "${ROOT_DIR}/src-tauri"
    cargo check --release
  )
  echo "============================================================"
  echo "[完成] 全栈测试、Sidecar 边车打包与 Release 预检全部通过！"
  echo "============================================================"
else
  echo "============================================================"
  echo "[4/4] Tauri v2 桌面端正式安装包打包 (src-tauri)"
  echo "============================================================"
  if command -v pnpm >/dev/null 2>&1 && pnpm --dir "${ROOT_DIR}" exec tauri --version >/dev/null 2>&1; then
    (
      cd "${ROOT_DIR}"
      pnpm exec tauri build
    )
  elif command -v pnpm >/dev/null 2>&1 && pnpm --dir "${ROOT_DIR}/frontend" exec tauri --version >/dev/null 2>&1; then
    (
      cd "${ROOT_DIR}"
      pnpm --dir "${ROOT_DIR}/frontend" exec tauri build --config "${ROOT_DIR}/src-tauri/tauri.conf.json"
    )
  elif command -v cargo >/dev/null 2>&1 && cargo tauri --version >/dev/null 2>&1; then
    (
      cd "${ROOT_DIR}"
      cargo tauri build
    )
  elif command -v npx >/dev/null 2>&1; then
    (
      cd "${ROOT_DIR}"
      npx --yes @tauri-apps/cli@2 build
    )
  else
    echo "[错误] 未检测到 Tauri CLI（pnpm tauri / cargo tauri / npx）。请安装 @tauri-apps/cli 或 tauri-cli 后重试，或使用 --check-only 仅执行编译预检。" >&2
    exit 1
  fi

  echo "============================================================"
  echo "[完成] 全栈测试、Sidecar 边车打包与 Tauri 桌面安装包构建全部完成！"
  echo "============================================================"
fi
