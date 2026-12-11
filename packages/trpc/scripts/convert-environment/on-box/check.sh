#!/usr/bin/env bash
# check.sh facts DIR [SKIP..]  on the golden's fork: write DIR/executables, print the trees without SKIP
# check.sh tree PATH    "<entries> <bytes> <sha256 of every entry>" of one tree, via rootdiff.py beside this file
# check.sh home-again DIR [SKIP..]  on the golden's fork after move.sh: re-read the home, re-copy to the
#                       drive each bucket that differs, print the buckets, the paths the home lost since
#                       DIR/home.paths was read, and the home as read again
# check.sh verify DIR   in the converted box's overlay: one "CHECK <name> PASS|FAIL <detail>" per check
# check.sh new-audit DIR  dpkg --audit lines the golden's own DIR/audit does not have
set -euo pipefail
. "$(dirname "$0")/contract.sh"
H="$SUPERSET_USER_HOME"

packages() { dpkg-query -W -f '${db:Status-Abbrev} ${Package}:${Architecture}=${Version}\n' | awk '$1 == "ii" { print $2 }' | sort -u; }
tree() { python3 -I "$(dirname "$0")/rootdiff.py" tree "$@"; }
executables() {
	local d p
	for d in /usr/local/bin /usr/local/sbin "$H/.local/bin" "$H/.bun/bin" "$H/.cargo/bin" "$H/go/bin" "$H/.npm-global/bin"; do
		[ -d "$d" ] || continue
		find "$d" -maxdepth 1 \( -type f -o -type l \) -print | while IFS= read -r p; do [ -x "$p" ] && echo "$p" || true; done
	done
}
accounts() { awk -F: '{ print "user " $1 " " $3 }' /etc/passwd; awk -F: '{ print "group " $1 " " $3 }' /etc/group; }
check() { echo "CHECK $1 $2"; }
home_again() {
	local dir="$1" dh="$SUPERSET_DRIVE_HOME_DIR" s b again
	shift
	[ -s "$dir/home.paths" ] || { echo "no first read of the home at $dir/home.paths" >&2; return 1; }
	local drive_skip=()
	for s in "$@"; do [[ "$s" == "$H"/* ]] && drive_skip+=("$dh${s#"$H"}"); done
	again="$(TREE_BUCKETS="$dir/home.buckets" TREE_PATHS="$dir/home.again.paths" tree "$H" "$@")"
	TREE_BUCKETS="$dir/drive.buckets" tree "$dh" "${drive_skip[@]}" > /dev/null
	local differ
	differ="$(sort "$dir/home.buckets" "$dir/drive.buckets" | uniq -u | cut -f1 | sort -u)"
	while IFS= read -r b; do
		[ -n "$b" ] || continue
		rm -rf -- "${dh:?}/$b"
		[ -e "$H/$b" ] || [ -L "$H/$b" ] || continue
		tar -C "$H" --xattrs --xattrs-include='*' --acls --numeric-owner -S -cpf - -- "$b" |
			tar -C "$dh" --xattrs --xattrs-include='*' --acls --numeric-owner -xpf -
	done <<< "$differ"
	echo "recopied $(printf '%s' "$differ" | paste -sd' ' -)"
	echo "lost $(LC_ALL=C comm -23 <(LC_ALL=C sort "$dir/home.paths") <(LC_ALL=C sort "$dir/home.again.paths") | head -3 | paste -sd' ' -)"
	echo "home $again"
}
# Each dpkg --audit line keyed by its section's first line, so a package that moved section is new.
sections() { awk 'NF == 0 { s = ""; next } s == "" { s = $0 } { print s "\t" $0 }'; }
new_audit() {
	[ -f "$1/audit" ] || { echo "no golden audit at $1/audit"; return; }
	{ dpkg --audit 2>&1 || true; } | sections |
		awk 'FILENAME == ARGV[1] { had[$0]; next } !($0 in had) { print substr($0, index($0, "\t") + 1) }' <(sections < "$1/audit") -
}

case "$1" in
facts)
	executables > "$2/executables"
	dpkg --audit > "$2/audit" 2>&1 || true
	home="$(TREE_BUCKETS="$2/home.buckets" TREE_PATHS="$2/home.paths" tree "$H" "${@:3}")"
	workspace="$(tree "$SUPERSET_WORKSPACE_DIR" "${@:3}")"
	echo "home $home"
	echo "workspace $workspace"
	;;
tree) tree "$2" ;;
home-again) home_again "$2" "${@:3}" ;;
new-audit) new_audit "$2" ;;
verify)
	fs="$(findmnt -no FSTYPE /)"
	[ "$fs" = overlay ] && check overlay PASS || check overlay "FAIL root is $fs"
	audit="$(new_audit "$2")"
	[ -z "$audit" ] && check dpkg-audit "PASS $(grep -c . "$2/audit") inherited" || check dpkg-audit "FAIL $(echo "$audit" | head -3 | tr '\n' ' ')"
	sort -u -o "$2/packages" "$2/packages"
	missing="$(comm -3 "$2/packages" <(packages))"
	total="$(wc -l < "$2/packages")"
	n="$(printf '%s' "$missing" | grep -c . || true)"
	[ "$n" = 0 ] && check packages "PASS $total/$total" || check packages "FAIL $n differ from $total expected: $(echo $missing | head -c 300)"
	ok=0 all=0 bad="" in_tmp=""
	while IFS= read -r p; do
		grep -qxF -- "$p" "$2/dropped" && continue
		# The box never keeps /tmp, so a link into it cannot be carried.
		if [ -L "$p" ] && [[ "$(readlink -m -- "$p")" == /tmp/* ]]; then in_tmp="$in_tmp $p"; continue; fi
		all=$((all + 1))
		if [ -x "$p" ] && [ -e "$(readlink -f "$p")" ]; then ok=$((ok + 1)); else bad="$bad $p"; fi
	done < "$2/executables"
	not_carried="${in_tmp:+, not carried (links into /tmp):$in_tmp}"
	[ "$ok" = "$all" ] && check executables "PASS $ok/$all$not_carried" || check executables "FAIL $ok/$all missing$bad$not_carried"
	sort -u -o "$2/accounts" "$2/accounts"
	missing="$(comm -23 "$2/accounts" <(accounts | sort -u))"
	total="$(grep -c . "$2/accounts" || true)"
	n="$(printf '%s' "$missing" | grep -c . || true)"
	[ "$n" = 0 ] && check accounts "PASS $total/$total" || check accounts "FAIL $n of $total missing or renumbered: $(echo $missing | head -c 300)"
	;;
*) echo "usage: check.sh facts|tree|verify" >&2; exit 64 ;;
esac
