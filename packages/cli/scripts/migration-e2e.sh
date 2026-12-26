#!/usr/bin/env bash
# Run the published updater only in a disposable container with no host mounts or network.
set -euo pipefail

target="${1:?expected Linux target}"
bundle="${2:?expected Paradev archive}"
case "$target" in
  linux-x64) digest=aaa671e05caa1b788e7f477b76fa3ab5de32bde4de871eaa7af6b12bf32e612a ;;
  linux-arm64) digest=127fafdf80fdb9fcf3483a1de01a837d4bfb2b44603a9a50303cf4d3bc649e64 ;;
  *) exit 1 ;;
esac
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
curl -fsSL "https://github.com/paradevai/paradev/releases/download/cli-v2.0.24/superset-$target.tar.gz" -o "$tmp/legacy.tar.gz"
cp "$bundle" "$tmp/current.tar.gz"
cp "$(dirname "$0")/../../../apps/marketing/public/cli/install.sh" "$tmp/"
cat >"$tmp/test.sh" <<'EOF'
set -euo pipefail
echo "$digest  legacy.tar.gz" | sha256sum --check
export HOME=/home SHELL=/bin/bash
root=$HOME/superset
mkdir -p "$HOME/.paradev/bin" "$HOME/.paradev/worktrees/demo"
echo desktop >"$HOME/.paradev/bin/paradev"
echo work >"$HOME/.paradev/worktrees/demo/untracked"
mkdir -p "$root/lib" "$root/projects" "$root.bak" "$root.failed" fresh
tar -xzf legacy.tar.gz -C "$root"
tar -xzf current.tar.gz -C fresh
version=$(fresh/bin/superset --version)
[[ $("$root/bin/superset" --version) == 2.0.24 ]]
sha256sum "$HOME/.paradev/bin/paradev" "$HOME/.paradev/worktrees/demo/untracked" "$root/bin/superset" >checksums
for file in "$root/lib/personal" "$root/projects/.env" "$root.bak/work" "$root.failed/work"; do
  echo personal >"$file"
  sha256sum "$file" >>checksums
done
ln -s ../projects/.env "$root/projects/link"

base=github/paradevai/paradev/releases/download
mkdir -p "$base/cli-v2-latest" "$base/cli-v$version" "$base/cli-v2.0.24"
mkdir -p "$base/cli-v99.0.1"
ln "$PWD/current.tar.gz" "$base/cli-v99.0.1/paradev-$target.tar.gz"
echo "$version" >"$base/cli-v2-latest/version.txt"
ln "$PWD/legacy.tar.gz" "$base/cli-v2.0.24/superset-$target.tar.gz"
ln "$PWD/current.tar.gz" "$base/cli-v$version/paradev-$target.tar.gz"
openssl req -x509 -newkey rsa:2048 -nodes -keyout key -out cert -days 1 \
  -subj /CN=github.com -addext subjectAltName=DNS:github.com 2>/dev/null
export NODE_EXTRA_CA_CERTS=$PWD/cert CURL_CA_BUNDLE=$PWD/cert
export root version
python3 - <<'PY'
import functools, http.server, ssl, subprocess, threading
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
ctx.load_cert_chain("cert", "key")
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory="github")
server = http.server.ThreadingHTTPServer(("127.0.0.1", 443), handler)
server.socket = ctx.wrap_socket(server.socket, server_side=True)
threading.Thread(target=server.serve_forever, daemon=True).start()
subprocess.run(["bash", "check.sh"], check=True)
PY
EOF
cat >"$tmp/check.sh" <<'EOF'
set -euo pipefail
if "$root/bin/superset" update --force >old.log 2>&1; then exit 1; fi
grep '404' old.log
if "$root/bin/superset" update --force --version 99.0.1 >pin.log 2>&1; then exit 1; fi
grep '404' pin.log
sha256sum --check checksums

(
  export HOME=/test/ssh
  export SUPERSET_HOME="$HOME/superset"
  mkdir -p "$SUPERSET_HOME/projects" "$HOME/.superset"
  echo work >"$SUPERSET_HOME/projects/local"
  if SUPERSET_VERSION=cli-v2.0.6 sh install.sh >pin-error.log 2>&1; then exit 1; fi
  test ! -e "$HOME/.paradev/runtime"
  SUPERSET_VERSION=cli-v2.0.6 sh install.sh --no-next-steps
  test ! -L "$HOME/.superset"
  test "$SUPERSET_HOME/bin/superset" -ef "$HOME/.paradev/runtime/bin/superset"
  test "$SUPERSET_HOME/bin/superset-host" -ef "$HOME/.paradev/runtime/bin/superset-host"
  [[ $("$SUPERSET_HOME/bin/superset" --version) == "$version" ]]
  test "$(cat "$SUPERSET_HOME/projects/local")" = work
)
if SUPERSET_HOME="$root" sh install.sh --no-next-steps >occupied.log 2>&1; then exit 1; fi
grep 'Refusing to overwrite' occupied.log
runtime="$HOME/.paradev/runtime"
mkdir "$runtime"
echo mine >"$runtime/project"
if sh install.sh >collision.log 2>&1; then exit 1; fi
grep 'unmanaged or modified' collision.log
test "$(cat "$runtime/project")" = mine
mv "$runtime" "$HOME/personal"
if SUPERSET_VERSION=cli-v99.0.1 sh install.sh --no-next-steps >wrong.log 2>&1; then exit 1; fi
grep 'Unexpected release version' wrong.log
sh install.sh --no-next-steps
[[ $("$runtime/bin/paradev" --version) == "$version" ]]
"$runtime/bin/paradev" update --check --json | grep "$version"
SUPERSET_INSTALL_ROOT="$root" "$runtime/bin/superset" update --force
"$runtime/bin/paradev" update --force --version "$version"
if fresh/bin/superset update --force >unmanaged.log 2>&1; then exit 1; fi
grep 'not a managed standalone' unmanaged.log
(cd fresh && find . -type f -print0 | xargs -0 sha256sum) >bundle
(cd "$runtime" && sha256sum --quiet --check /test/bundle)
echo work >"$runtime/project"
if "$runtime/bin/paradev" update --force >edit.log 2>&1; then exit 1; fi
grep 'unmanaged or modified' edit.log
test "$(cat "$runtime/project")" = work
sha256sum --check checksums
test -L "$root/projects/link"
EOF
tar -cf - -C "$tmp" . | docker run --rm -i --network none --add-host github.com:127.0.0.1 \
  -e "target=$target" -e "digest=$digest" -w /test node:22-bookworm \
  bash -ec 'tar -xf -; bash test.sh'
