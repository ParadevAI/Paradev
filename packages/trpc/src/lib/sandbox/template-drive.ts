import { SANDBOX_PATHS, SANDBOX_USER } from "@superset/shared/sandbox/contract";

/** Runs a build command as the user inside the builder's overlay, keeping the command's env. */
export const IN_OVERLAY = `sudo --preserve-env ${SANDBOX_PATHS.overlayRootCommand} run setpriv --reuid=${SANDBOX_USER} --regid=${SANDBOX_USER} --init-groups -- `;

/**
 * The builder's v2 layout on a new template drive: the image's home copied
 * to the drive, the four binds the boot makes, then the overlay.
 */
export const TEMPLATE_LAYOUT_SCRIPT = `set -euo pipefail
. ${SANDBOX_PATHS.contract}
[ "$("$SUPERSET_OVERLAY_ROOT_COMMAND" status)" = live ] && exit 0
install -d -o "$SUPERSET_USER" -g "$SUPERSET_USER" "$SUPERSET_DRIVE_WORKSPACE_DIR" "$SUPERSET_DRIVE_HOME_DIR"
install -d "$SUPERSET_DRIVE_STATE_DIR" "$SUPERSET_DRIVE_DOCKER_DIR"
mountpoint -q "$SUPERSET_USER_HOME" || cp -a "$SUPERSET_USER_HOME"/. "$SUPERSET_DRIVE_HOME_DIR"/
while read -r src dst; do
	mkdir -p "$dst"
	mountpoint -q "$dst" || mount --bind "$src" "$dst"
done <<END
$SUPERSET_DRIVE_WORKSPACE_DIR $SUPERSET_WORKSPACE_DIR
$SUPERSET_DRIVE_HOME_DIR $SUPERSET_USER_HOME
$SUPERSET_DRIVE_STATE_DIR $SUPERSET_STATE_DIR
$SUPERSET_DRIVE_DOCKER_DIR $SUPERSET_DOCKER_DIR
END
"$SUPERSET_OVERLAY_ROOT_COMMAND" enter true`;

/**
 * Ends every process in the overlay, so the upper is still; drops from the
 * upper and home what a build leaves behind; unmounts the upper. Prints each
 * sign-in or key a workspace would inherit, one per line.
 */
export const SEAL_TEMPLATE_SCRIPT = `set -euo pipefail
. ${SANDBOX_PATHS.contract}
if ns="$("$SUPERSET_OVERLAY_ROOT_COMMAND" run readlink /proc/self/ns/mnt 2>/dev/null)"; then
	for _ in $(seq 1 100); do
		pids="$(for p in /proc/[0-9]*; do [ "$(readlink "$p/ns/mnt" 2>/dev/null)" = "$ns" ] && echo "\${p#/proc/}"; done || true)"
		[ -n "$pids" ] || break
		kill -9 $pids 2>/dev/null || true
		sleep 0.1
	done
	[ -z "$pids" ] || { echo "still in the overlay: $pids" >&2; exit 1; }
fi
upper="$SUPERSET_OVERLAY_UPPER_FS/upper" home="$SUPERSET_DRIVE_HOME_DIR"
rm -rf "$upper"/var/cache/apt "$upper"/var/lib/apt/lists "$upper"/var/log "$upper"/root \\
	"$home"/.bash_history "$home"/.npm/_cacache "$home"/.bun/install/cache "$home"/.cache/pip "$home"/.cache/yarn
for f in "$home"/.codex/auth.json "$home"/.claude/.credentials.json "$home"/.config/gh/hosts.yml \\
	"$home"/.git-credentials "$upper"/etc/ssh/ssh_host_*; do
	[ ! -e "$f" ] || echo "$f"
done
for f in "$home"/.ssh "$home"/.npmrc; do
	[ ! -e "$f" ] || grep -rlIE 'PRIVATE KEY|_(auth|authToken|password)[[:space:]]*=[[:space:]]*[^$[:space:]]' "$f" || [ $? -eq 1 ]
done
configs="$(mktemp)"
for f in "$home"/.gitconfig "$home"/.config/git/config "$upper"/etc/gitconfig; do
	[ ! -f "$f" ] || printf '%s\\0' "$f"
done > "$configs"
find "$SUPERSET_DRIVE_WORKSPACE_DIR" -maxdepth 4 -path '*/.git/config' -type f -print0 >> "$configs"
while IFS= read -r -d '' f; do
	git config -f "$f" --get-regexp '^(credential\\..*|http\\..*extraheader)$' > /dev/null && echo "$f" || [ $? -eq 1 ]
done < "$configs"
mountpoint -q "$SUPERSET_OVERLAY_UPPER_FS" && umount "$SUPERSET_OVERLAY_UPPER_FS"
sync`;
