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
 * upper what a build leaves behind, host keys included, and unmounts it.
 * `stopBuildBox` then scrubs home and the checkout through the binds, as for
 * a golden.
 */
export const SEAL_TEMPLATE_SCRIPT = `set -euo pipefail
. ${SANDBOX_PATHS.contract}
upper_fs=/var/lib/superset-overlay/upper
mountpoint -q "$upper_fs" || { echo "the upper is not mounted: a seal already ran, so there is nothing left to strip" >&2; exit 1; }
if ns="$("$SUPERSET_OVERLAY_ROOT_COMMAND" run readlink /proc/self/ns/mnt 2>/dev/null)"; then
	for _ in $(seq 1 100); do
		pids="$(for p in /proc/[0-9]*; do [ "$(readlink "$p/ns/mnt" 2>/dev/null)" = "$ns" ] && echo "\${p#/proc/}"; done || true)"
		[ -n "$pids" ] || break
		kill -9 $pids 2>/dev/null || true
		sleep 0.1
	done
	[ -z "$pids" ] || { echo "still in the overlay: $pids" >&2; exit 1; }
fi
rm -rf "$upper_fs"/upper/var/cache/apt "$upper_fs"/upper/var/lib/apt/lists "$upper_fs"/upper/var/log \\
	"$upper_fs"/upper/root "$upper_fs"/upper/etc/ssh/ssh_host_*
umount "$upper_fs"
sync`;
