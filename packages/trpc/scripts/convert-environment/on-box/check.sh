#!/usr/bin/env bash
# check.sh facts DIR    on the golden's fork: write DIR/packages and DIR/executables, print the trees
# check.sh tree PATH    "<files> <bytes>" of one tree
# check.sh verify DIR   in the converted box's overlay: one "CHECK <name> PASS|FAIL <detail>" per check
set -euo pipefail
. /etc/superset/contract.sh
H="$SUPERSET_USER_HOME"

packages() { dpkg-query -W -f '${db:Status-Abbrev} ${Package}\n' | awk '$1 == "ii" { print $2 }' | sort -u; }
tree() { echo "$(find "$1" -xdev | wc -l) $(find "$1" -xdev -type f -printf '%s\n' | awk '{ s += $1 } END { print s + 0 }')"; }
executables() {
	local d p
	for d in /usr/local/bin /usr/local/sbin "$H/.local/bin" "$H/.bun/bin" "$H/.cargo/bin" "$H/go/bin" "$H/.npm-global/bin"; do
		[ -d "$d" ] || continue
		find "$d" -maxdepth 1 \( -type f -o -type l \) -print | while IFS= read -r p; do [ -x "$p" ] && echo "$p" || true; done
	done
}
check() { echo "CHECK $1 $2"; }

case "$1" in
facts)
	packages > "$2/packages"
	executables > "$2/executables"
	echo "home $(tree "$H")"
	echo "workspace $(tree "$SUPERSET_WORKSPACE_DIR")"
	;;
tree) tree "$2" ;;
verify)
	fs="$(findmnt -no FSTYPE /)"
	[ "$fs" = overlay ] && check overlay PASS || check overlay "FAIL root is $fs"
	if update-ca-certificates > /dev/null 2>&1 && ldconfig; then
		audit="$(dpkg --audit 2>&1)" || true
		[ -z "$audit" ] && check dpkg-audit PASS || check dpkg-audit "FAIL $(echo "$audit" | head -3 | tr '\n' ' ')"
	else
		check dpkg-audit "FAIL update-ca-certificates or ldconfig failed"
	fi
	missing="$(comm -23 "$2/packages" <(packages))"
	total="$(wc -l < "$2/packages")"
	n="$(printf '%s' "$missing" | grep -c . || true)"
	[ "$n" = 0 ] && check packages "PASS $total/$total" || check packages "FAIL $((total - n))/$total missing $(echo $missing | head -c 300)"
	ok=0 all=0 bad=""
	while IFS= read -r p; do
		all=$((all + 1))
		if [ -x "$p" ] && [ -e "$(readlink -f "$p")" ]; then ok=$((ok + 1)); else bad="$bad $p"; fi
	done < "$2/executables"
	[ "$ok" = "$all" ] && check executables "PASS $ok/$all" || check executables "FAIL $ok/$all missing$bad"
	;;
*) echo "usage: check.sh facts|tree|verify" >&2; exit 64 ;;
esac
