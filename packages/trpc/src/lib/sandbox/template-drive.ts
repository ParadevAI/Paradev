import { SANDBOX_PATHS, SANDBOX_USER } from "@superset/shared/sandbox/contract";

/**
 * Runs a build command as the user inside the builder's overlay, keeping the
 * command's env. sudo sets USER and LOGNAME to root and setpriv keeps them.
 */
export const IN_OVERLAY = `sudo --preserve-env ${SANDBOX_PATHS.overlayRootCommand} run setpriv --reuid=${SANDBOX_USER} --regid=${SANDBOX_USER} --init-groups -- env HOME=${SANDBOX_PATHS.home} USER=${SANDBOX_USER} LOGNAME=${SANDBOX_USER} `;

export const TEMPLATE_LAYOUT_SCRIPT = `set -euo pipefail
. ${SANDBOX_PATHS.contract}
install -d -o "$SUPERSET_USER" -g "$SUPERSET_USER" "$SUPERSET_DRIVE_HOME_DIR"
install -d "$SUPERSET_DRIVE_STATE_DIR" "$SUPERSET_DRIVE_DOCKER_DIR"
[ -d "$SUPERSET_DRIVE_WORKSPACE_DIR" ] || cp -a "$SUPERSET_USER_HOME"/. "$SUPERSET_DRIVE_HOME_DIR"/
install -d -o "$SUPERSET_USER" -g "$SUPERSET_USER" "$SUPERSET_DRIVE_WORKSPACE_DIR"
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

const UPPER_FS = "/var/lib/superset-overlay/upper";

const UPPER_INHERITED_IDENTITY = [
	"upper/var/cache/apt",
	"upper/var/lib/apt/lists",
	"upper/var/log",
	"upper/root",
	"upper/etc/ssh/ssh_host_*",
]
	.map((path) => `"$upper_fs"/${path}`)
	.join(" ");

/**
 * Ends every process in the overlay, so the upper is still; drops from the
 * upper what a build leaves behind, host keys included, and unmounts it.
 * `stopBuildBox` then scrubs home and the checkout through the binds, as for
 * a golden.
 */
export const SEAL_TEMPLATE_SCRIPT = `set -euo pipefail
. ${SANDBOX_PATHS.contract}
upper_fs=${UPPER_FS}
mountpoint -q "$upper_fs" || exit 0
if ns="$("$SUPERSET_OVERLAY_ROOT_COMMAND" run readlink /proc/self/ns/mnt 2>/dev/null)"; then
	for _ in $(seq 1 100); do
		pids="$(for p in /proc/[0-9]*; do [ "$(readlink "$p/ns/mnt" 2>/dev/null)" = "$ns" ] && echo "\${p#/proc/}"; done || true)"
		[ -n "$pids" ] || break
		kill -9 $pids 2>/dev/null || true
		sleep 0.1
	done
	[ -z "$pids" ] || { echo "still in the overlay: $pids" >&2; exit 1; }
fi
rm -rf ${UPPER_INHERITED_IDENTITY}
umount "$upper_fs"
sync`;

export const SCRUB_TEMPLATE_UPPER_SCRIPT = `upper_fs=${UPPER_FS}
if [ -f ${SANDBOX_PATHS.workspaceDrive}/upper.img ]; then
	mkdir -p "$upper_fs"
	mount -o loop,noatime ${SANDBOX_PATHS.workspaceDrive}/upper.img "$upper_fs"
	trap 'umount "$upper_fs"' EXIT
	rm -rf ${UPPER_INHERITED_IDENTITY} "$upper_fs"/upper/tmp "$upper_fs"/upper/var/tmp "$upper_fs"/trash
	sync -f "$upper_fs"
	fstrim "$upper_fs"
	trap - EXIT
	umount "$upper_fs"
fi`;
