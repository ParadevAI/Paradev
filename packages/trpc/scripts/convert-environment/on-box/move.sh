#!/usr/bin/env bash
# move.sh: moves this unbooted test copy of a golden onto the drive. Run as root with the drive
# mounted read-write and $D/.convert holding rootdiff.py, b_old.tsv, b_new.tsv, status.b_old and
# status.b_new. The box's own disk is only read. The last line is one JSON object.
set -euo pipefail
. "$(dirname "$0")/contract.sh"
D="$SUPERSET_WORKSPACE_DRIVE_DIR"
M="$D/.convert"
UP=/var/lib/convert-upper
T0="$(date +%s.%N)"
# The merged account files hold the user's password hashes and the work dir is on the drive.
trap 'rm -rf -- "$M/accounts" "$M/accounts.b_old.json" "$M/accounts.b_new.json"' EXIT

[ -n "$(ls -A "$SUPERSET_USER_HOME" 2>/dev/null)" ] || { echo "nothing to move at $SUPERSET_USER_HOME" >&2; exit 1; }
[ -d "$SUPERSET_WORKSPACE_DIR" ] || { echo "nothing to move at $SUPERSET_WORKSPACE_DIR" >&2; exit 1; }
mountpoint -q "$D" || { echo "no drive at $D" >&2; exit 1; }
[ ! -e "$SUPERSET_DRIVE_WORKSPACE_DIR" ] || { echo "drive already laid out" >&2; exit 1; }
if pgrep -x dockerd > /dev/null; then echo "dockerd is running: the box was booted" >&2; exit 1; fi

copy() {
	mkdir -p "$2"
	[ -d "$1" ] || return 0
	tar -C "$1" --xattrs --xattrs-include='*' --acls --numeric-owner -S -cpf - . |
		tar -C "$2" --xattrs --xattrs-include='*' --acls --numeric-owner -xpf -
}
copy "$SUPERSET_USER_HOME" "$SUPERSET_DRIVE_HOME_DIR"
copy "$SUPERSET_STATE_DIR" "$SUPERSET_DRIVE_STATE_DIR"
copy "$SUPERSET_DOCKER_DIR" "$SUPERSET_DRIVE_DOCKER_DIR"
copy "$SUPERSET_WORKSPACE_DIR" "$SUPERSET_DRIVE_WORKSPACE_DIR"

python3 -I "$M/rootdiff.py" diff / "$M"

IMAGE="$D/upper.img"
truncate -s "$(df -B1 --output=size / | tail -1)" "$IMAGE"
mkfs.ext4 -q -F -m 0 "$IMAGE"
mkdir -p "$UP"
mount -o noatime "$(losetup --find --show "$IMAGE")" "$UP"
install -d -m 0755 "$UP/upper" "$UP/work"
tar -C / --null --no-recursion -T "$M/upper.list" --xattrs --xattrs-include='*' --acls --numeric-owner -S -cpf - |
	tar -C "$UP/upper" --xattrs --xattrs-include='*' --acls --numeric-owner -xpf -
FORK="$(python3 -I "$M/rootdiff.py" upper / "$M/upper.list")"
COPY="$(python3 -I "$M/rootdiff.py" upper "$UP/upper" "$M/upper.list")"
[ "$FORK" = "$COPY" ] || { echo "the upper copy differs: fork $FORK, drive $COPY" >&2; exit 1; }
while IFS= read -r -d '' gone; do
	parent="$UP/upper$(dirname "$gone")"
	[ "$(realpath -m "$parent")" = "$parent" ] || { echo "whiteout under a link: $gone" >&2; exit 1; }
	rm -rf "$UP/upper$gone"
	mknod "$UP/upper$gone" c 0 0
done < "$M/whiteouts.list"
# The boot sets this on the lower only, where the golden's /etc/gitconfig in the upper hides it.
G="$UP/upper/etc/gitconfig"
[ ! -f "$G" ] || git config -f "$G" --get core.fsync > /dev/null || git config -f "$G" core.fsync objects ||
	echo "core.fsync not set: the golden's /etc/gitconfig does not parse" >&2
if [ -f "$M/status.merged" ]; then
	install -D -m 0644 "$M/status.merged" "$UP/upper/var/lib/dpkg/status"
fi
if [ -d "$M/accounts/etc" ]; then
	for merged in "$M"/accounts/etc/*; do
		cat "$merged" > "$UP/upper/etc/$(basename "$merged")"
	done
fi
UPPER_BYTES="$(du -sb "$UP/upper" | cut -f1)"
dev="$(findmnt -no SOURCE "$UP")"
umount "$UP"
losetup -d "$dev"
sync
printf '{"seconds":%s,"upper":"%s","upperBytes":%s,"driveBytes":%s,"diff":%s}\n' \
	"$(awk -v a="$T0" -v b="$(date +%s.%N)" 'BEGIN { printf "%.1f", b - a }')" "$COPY" "$UPPER_BYTES" \
	"$(df -B1 --output=used "$D" | tail -1 | tr -d ' ')" "$(cat "$M/diff.json")"
