#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WASM_DIR="$ROOT_DIR/wasm"

export PATH="$HOME/.cargo/bin:$PATH"

if ! command -v rustup >/dev/null 2>&1; then
  echo "rustup not found. Install Rust from https://rustup.rs first." >&2
  exit 1
fi

if [[ "${SKIP_RUSTUP_UPDATE:-0}" != "1" ]]; then
  rustup update stable
  rustup default stable
fi

rustup target add wasm32-unknown-unknown

if ! command -v wasm-pack >/dev/null 2>&1; then
  cargo install wasm-pack --locked
fi

cd "$WASM_DIR"
wasm-pack build --target web --out-dir ../wasm

echo "WASM build complete. Reload the app; precision log should show KERNEL WASM."
