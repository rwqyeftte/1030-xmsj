#!/bin/zsh
set -eu

cd -- "${0:A:h}"
board_url='http://127.0.0.1:5188/me/projects/project-demo-01/archive?view=board&mode=overview'
service='local.xmsj.board-preview'
domain="gui/$(id -u)"

board_ready() {
  curl --noproxy '*' -fsS --max-time 2 "$board_url" 2>/dev/null | grep -Fq '<title>文献研究中心'
}

if ! board_ready; then
  if launchctl print "$domain/$service" >/dev/null 2>&1; then
    launchctl kickstart "$domain/$service"
  else
    node_bin="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node"
    if [[ ! -x "$node_bin" ]]; then
      node_bin="$(command -v node)" || { print -u2 '需要先安装 Node.js 22 或更新版本。'; exit 1; }
    fi
    vite_bin="$PWD/node_modules/vite/bin/vite.js"
    [[ -f "$vite_bin" ]] || { print -u2 '项目依赖缺失，请先在项目目录运行 npm ci。'; exit 1; }
    launchctl submit -l "$service" -- "$node_bin" "$vite_bin" "$PWD" --host 127.0.0.1 --port 5188 --strictPort
  fi
  for attempt in {1..30}; do
    board_ready && break
    sleep 0.3
  done
fi

if board_ready; then
  print '白板服务已就绪。请在原来的浏览器里打开：'
  print -r -- "$board_url"
else
  print -u2 '白板未能在 5188 端口启动。可用 lsof -nP -iTCP:5188 -sTCP:LISTEN 查看端口占用。'
  exit 1
fi
