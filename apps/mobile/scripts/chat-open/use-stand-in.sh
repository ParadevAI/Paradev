#!/usr/bin/env bash
# Points the app at the stand-in (on) or at the dev API itself (off), then
# restarts Metro: app.config.ts reads the root .env once, at start.
#
#   apps/mobile/scripts/chat-open/use-stand-in.sh on
#   apps/mobile/scripts/chat-open/use-stand-in.sh off
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../../../.."
MARK="# chat-open stand-in"

sed -i.bak "/ $MARK\$/d" .env && rm -f .env.bak
case "${1:-}" in
on)
	port="$(bash -c 'set -a; . ./.env; echo "$RELAY_PORT"')"
	[ -z "$(tail -c1 .env)" ] || echo >>.env
	echo "EXPO_PUBLIC_API_URL=\"http://localhost:$port\" $MARK" >>.env
	;;
off) ;;
*)
	echo "usage: use-stand-in.sh on|off" >&2
	exit 1
	;;
esac

pid_file=.tmp/eas-dev/metro.pid
if [ -f "$pid_file" ]; then
	pid="$(cat "$pid_file")"
	pkill -P "$pid" 2>/dev/null || true
	kill "$pid" 2>/dev/null || true
	rm -f "$pid_file"
fi
echo "stand-in ${1}. Run apps/mobile/scripts/eas-dev.sh, then eas-dev.sh --reload."
