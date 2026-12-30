#!/usr/bin/env bash
# 将 FastAPI 后端打包为跨平台单文件 Sidecar 二进制，输出至 src-tauri/binaries/
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_DIR="${ROOT_DIR}/backend"
BINARIES_DIR="${ROOT_DIR}/src-tauri/binaries"
BUILD_WORK_DIR="${BACKEND_DIR}/build/pyinstaller"
SPEC_DIR="${BACKEND_DIR}/build/spec"

# 定位项目虚拟环境中的 PyInstaller（兼容 macOS/Linux 与 Windows Git Bash）
if [[ -x "${ROOT_DIR}/.venv/bin/pyinstaller" ]]; then
  PYINSTALLER_BIN="${ROOT_DIR}/.venv/bin/pyinstaller"
elif [[ -x "${ROOT_DIR}/.venv/Scripts/pyinstaller.exe" ]]; then
  PYINSTALLER_BIN="${ROOT_DIR}/.venv/Scripts/pyinstaller.exe"
elif command -v pyinstaller >/dev/null 2>&1; then
  PYINSTALLER_BIN="$(command -v pyinstaller)"
else
  echo "[错误] 未在项目虚拟环境或 PATH 中找到 PyInstaller（${ROOT_DIR}/.venv/bin/pyinstaller）。" >&2
  echo "请先激活虚拟环境并安装：" >&2
  echo "  .venv/bin/pip install pyinstaller   # macOS / Linux" >&2
  echo "  pip install pyinstaller             # 已激活虚拟环境" >&2
  exit 1
fi

# 解析当前构建机 Target Triple（供 Tauri externalBin 命名规范兼容）
detect_target_triple() {
  if command -v rustc >/dev/null 2>&1; then
    rustc -vV | awk '/^host:/ { print $2 }'
    return
  fi

  local os arch
  os="$(uname -s)"
  arch="$(uname -m)"
  case "${os}:${arch}" in
    Darwin:arm64) echo "aarch64-apple-darwin" ;;
    Darwin:x86_64) echo "x86_64-apple-darwin" ;;
    Linux:x86_64) echo "x86_64-unknown-linux-gnu" ;;
    Linux:aarch64) echo "aarch64-unknown-linux-gnu" ;;
    MINGW*:x86_64|MSYS*:x86_64|CYGWIN*:x86_64) echo "x86_64-pc-windows-msvc" ;;
    *) echo "unknown-target" ;;
  esac
}

TARGET_TRIPLE="$(detect_target_triple)"
mkdir -p "${BINARIES_DIR}" "${BUILD_WORK_DIR}" "${SPEC_DIR}"

echo "[Sidecar] 开始使用 PyInstaller 打包单文件后端（目标平台：${TARGET_TRIPLE}）..."

STRIP_ARGS=()
# NOTE: 仅在 Linux 上使用 --strip；macOS 上 strip 会破坏 PyInstaller Mach-O ad-hoc 代码签名
if [[ "${TARGET_TRIPLE}" == *"linux"* ]]; then
  STRIP_ARGS+=(--strip)
fi

# NOTE: 显式声明 Uvicorn 动态协议模块、FastAPI 表单解析、Excel 读写与异步 SQLite 驱动，防止冻结后运行时缺包；同时剔除测试与 GUI 无关模块瘦身
"${PYINSTALLER_BIN}" \
  --noconfirm \
  --clean \
  --onefile \
  "${STRIP_ARGS[@]}" \
  --name "lan-raffle-backend" \
  --paths "${BACKEND_DIR}" \
  --distpath "${BINARIES_DIR}" \
  --workpath "${BUILD_WORK_DIR}" \
  --specpath "${SPEC_DIR}" \
  --exclude-module "pytest" \
  --exclude-module "_pytest" \
  --exclude-module "httpx" \
  --exclude-module "httpcore" \
  --exclude-module "tkinter" \
  --exclude-module "_tkinter" \
  --exclude-module "unittest" \
  --exclude-module "pydoc" \
  --exclude-module "doctest" \
  --exclude-module "test" \
  --exclude-module "pdb" \
  --exclude-module "xmlrpc" \
  --exclude-module "setuptools" \
  --exclude-module "pip" \
  --exclude-module "wheel" \
  --exclude-module "numpy" \
  --exclude-module "matplotlib" \
  --exclude-module "PIL" \
  --hidden-import "app.main" \
  --hidden-import "uvicorn.logging" \
  --hidden-import "uvicorn.loops" \
  --hidden-import "uvicorn.loops.auto" \
  --hidden-import "uvicorn.loops.asyncio" \
  --hidden-import "uvicorn.protocols" \
  --hidden-import "uvicorn.protocols.http" \
  --hidden-import "uvicorn.protocols.http.auto" \
  --hidden-import "uvicorn.protocols.http.h11_impl" \
  --hidden-import "uvicorn.protocols.websockets" \
  --hidden-import "uvicorn.protocols.websockets.auto" \
  --hidden-import "uvicorn.protocols.websockets.websockets_impl" \
  --hidden-import "uvicorn.lifespan" \
  --hidden-import "uvicorn.lifespan.on" \
  --hidden-import "h11" \
  --hidden-import "websockets" \
  --hidden-import "multipart" \
  --hidden-import "python_multipart" \
  --hidden-import "openpyxl" \
  --hidden-import "psutil" \
  --hidden-import "sqlalchemy.dialects.sqlite" \
  --hidden-import "sqlalchemy.dialects.sqlite.aiosqlite" \
  --hidden-import "aiosqlite" \
  --hidden-import "greenlet" \
  "${BACKEND_DIR}/app/main.py"

# 同时拷贝一份带 Target Triple 后缀的产物，兼容 Tauri externalBin 与直接同名拉起双约定
if [[ -f "${BINARIES_DIR}/lan-raffle-backend.exe" ]]; then
  cp -f "${BINARIES_DIR}/lan-raffle-backend.exe" "${BINARIES_DIR}/lan-raffle-backend-${TARGET_TRIPLE}.exe"
  echo "[Sidecar] 打包完成："
  ls -lh "${BINARIES_DIR}/lan-raffle-backend.exe" "${BINARIES_DIR}/lan-raffle-backend-${TARGET_TRIPLE}.exe"
elif [[ -f "${BINARIES_DIR}/lan-raffle-backend" ]]; then
  cp -f "${BINARIES_DIR}/lan-raffle-backend" "${BINARIES_DIR}/lan-raffle-backend-${TARGET_TRIPLE}"
  chmod +x "${BINARIES_DIR}/lan-raffle-backend" "${BINARIES_DIR}/lan-raffle-backend-${TARGET_TRIPLE}"
  echo "[Sidecar] 打包完成："
  ls -lh "${BINARIES_DIR}/lan-raffle-backend" "${BINARIES_DIR}/lan-raffle-backend-${TARGET_TRIPLE}"
else
  echo "[错误] PyInstaller 执行完成但未生成目标二进制文件。" >&2
  exit 1
fi
