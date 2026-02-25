#!/bin/sh
set -e

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
OS="$(uname -s)"

run_browser() {
  local port="8000"
  echo "Starting browser server on http://localhost:${port}/"
  cd "$ROOT_DIR"
  python3 -m http.server "$port"
}

run_tauri() {
  local port="5173"
  echo "Starting frontend server on http://localhost:${port}/"
  cd "$ROOT_DIR"
  python3 -m http.server "$port" >/dev/null 2>&1 &
  local server_pid=$!

  cleanup() {
    if kill -0 "$server_pid" >/dev/null 2>&1; then
      kill "$server_pid" >/dev/null 2>&1 || true
    fi
  }
  trap cleanup EXIT

  echo "Launching Tauri..."
  export PATH="$HOME/.cargo/bin:$PATH"
  cd "$ROOT_DIR/src-tauri"
  cargo tauri dev
}

lower() {
  printf "%s" "$1" | tr '[:upper:]' '[:lower:]'
}

if [ "$OS" = "Darwin" ]; then
  echo "Default: Desktop (Tauri)"
  printf "Run desktop? [Y/n] (type b for browser): "
  read choice
  choice_l="$(lower "${choice:-}")"
  case "$choice_l" in
    ""|"y"|"yes")
      run_tauri
      ;;
    "b"|"browser"|"n"|"no")
      run_browser
      ;;
    *)
      echo "Unknown choice, running desktop."
      run_tauri
      ;;
  esac
else
  echo "Default: Browser"
  printf "Run browser? [Y/n] (type d for desktop): "
  read choice
  choice_l="$(lower "${choice:-}")"
  case "$choice_l" in
    ""|"y"|"yes")
      run_browser
      ;;
    "d"|"desktop")
      run_tauri
      ;;
    *)
      echo "Unknown choice, running browser."
      run_browser
      ;;
  esac
fi
