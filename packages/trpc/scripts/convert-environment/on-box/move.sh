#!/usr/bin/env bash
# move.sh MODE (new|fallback): moves this unbooted test copy of a golden onto the drive.
# Run as root with the drive mounted read-write and $D/.convert holding rootdiff.py,
# b_new.tsv and status.b_new, and for MODE new also b_old.tsv and status.b_old.
# The box's own disk is only read. The drive's workspace/ is made last: until then a
# drive boot sees no layout.
set -euo pipefail
. /etc/superset/contract.sh
D="$SUPERSET_WORKSPACE_DRIVE_DIR"
M="$D/.convert"
UP=/var/lib/convert-upper
t() { date +%s.%N; }
since() { awk -v a="$1" -v b="$(t)" 'BEGIN { printf "%.1f", b - a }'; }

MODE="$1"
mountpoint -q "$D" || { echo "no drive at $D" >&2; exit 1; }
[ -f "$M/b_new.tsv" ] || { echo "no b_new manifest" >&2; exit 1; }
[ "$MODE" = fallback ] || [ -f "$M/b_old.tsv" ] || { echo "no b_old manifest" >&2; exit 1; }
[ ! -e "$SUPERSET_DRIVE_WORKSPACE_DIR" ] || { echo "drive already laid out" >&2; exit 1; }
if pgrep -x dockerd >/dev/null; then echo "dockerd is running: the box was booted" >&2; exit 1; fi
T0="$(t)"

copy() {
	mkdir -p "$2"
	[ -d "$1" ] || return 0
	tar -C "$1" --xattrs --xattrs-include='*' --acls --numeric-owner -S -cpf - . |
		tar -C "$2" --xattrs --xattrs-include='*' --acls --numeric-owner -xpf -
}
rm -rf "$D/workspace.part" "$SUPERSET_DRIVE_HOME_DIR" "$SUPERSET_DRIVE_STATE_DIR" "$SUPERSET_DRIVE_DOCKER_DIR"
copy "$SUPERSET_USER_HOME" "$SUPERSET_DRIVE_HOME_DIR"
copy "$SUPERSET_STATE_DIR" "$SUPERSET_DRIVE_STATE_DIR"
copy "$SUPERSET_DOCKER_DIR" "$SUPERSET_DRIVE_DOCKER_DIR"
copy "$SUPERSET_WORKSPACE_DIR" "$D/workspace.part"
echo "STEP folders $(since "$T0") bytes=$(du -sb "$SUPERSET_DRIVE_HOME_DIR" "$SUPERSET_DRIVE_STATE_DIR" "$SUPERSET_DRIVE_DOCKER_DIR" "$D/workspace.part" | awk '{ s += $1 } END { print s }')"

T1="$(t)"
python3 -I "$M/rootdiff.py" diff "$MODE" "$M"
python3 -I "$M/rootdiff.py" status "$MODE" "$M"
echo "STEP diff $(since "$T1")"

T2="$(t)"
IMAGE="$D/upper.img"
rm -f "$IMAGE" "$IMAGE.new"
truncate -s "$(df -B1 --output=size / | tail -1)" "$IMAGE.new"
mkfs.ext4 -q -F -m 0 "$IMAGE.new"
mkdir -p "$UP"
mount -o noatime "$(losetup --find --show "$IMAGE.new")" "$UP"
install -d -m 0755 "$UP/upper" "$UP/work"
tar -C / --null --no-recursion -T "$M/upper.list" --xattrs --xattrs-include='*' --acls --numeric-owner -S -cpf - |
	tar -C "$UP/upper" --xattrs --xattrs-include='*' --acls --numeric-owner -xpf -
while IFS= read -r -d '' gone; do
	rm -rf "$UP/upper$gone"
	mknod "$UP/upper$gone" c 0 0
done < "$M/whiteouts.list"
if ! cmp -s "$M/status.merged" "$M/status.b_new"; then
	install -d -m 0755 "$UP/upper/var/lib/dpkg"
	install -m 0644 "$M/status.merged" "$UP/upper/var/lib/dpkg/status"
fi
echo "STEP upper $(since "$T2") bytes=$(du -sb "$UP/upper" | cut -f1)"
dev="$(findmnt -no SOURCE "$UP")"
umount "$UP"
losetup -d "$dev"
mv -T "$IMAGE.new" "$IMAGE"

sync
mv -T "$D/workspace.part" "$SUPERSET_DRIVE_WORKSPACE_DIR"
sync
echo "MOVED total=$(since "$T0") drive_used=$(df -B1 --output=used "$D" | tail -1 | tr -d ' ')"
