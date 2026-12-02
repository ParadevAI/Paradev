"""Spike: add overlay mode to the superset-boot already on a box (its own version), in place."""
import sys
p = sys.argv[1]
s = open(p).read()
if "SUPERSET_OVERLAY_INNER" in s:
    print("already patched"); sys.exit(0)
def rep(a, b):
    global s
    assert s.count(a) == 1, a[:50]
    s = s.replace(a, b)
rep('stamp "boot.start pid=$$', 'if [ -z "${SUPERSET_OVERLAY_INNER:-}" ]; then\nstamp "boot.start pid=$$')
rep('link_agents\n\n# --- host-service', '''link_agents

# --- spike: in overlay mode every pass that changes the platform runs on the real root (the lower).
if [ "${SUPERSET_SANDBOX_OVERLAY:-}" = 1 ]; then
	mountpoint -q "${SUPERSET_DRIVE_DIR:-/mnt/superset-drive}" || refuse "overlay mode and no workspace drive is mounted"
	stamp "assets.start"; "$BUNDLE/setup" sync-assets >> "$SUPERSET_BOOT_LOG" 2>&1 || stamp "assets.failed continuing"; stamp "assets.end"
	stamp "steps.start"; "$BUNDLE/setup" run-steps after-host >> "$SUPERSET_BOOT_LOG" 2>&1; stamp "steps.end"
	link_agents
	stamp "overlay.enter"
	SUPERSET_OVERLAY_INNER=1 SUPERSET_BOOT_REEXEC=1 exec /usr/local/bin/superset-overlay-root enter "$0" "$@"
fi
else
	BUNDLE="${SUPERSET_BUNDLE_ROOT}/current"
	stamp "overlay.inside root=$(findmnt -no FSTYPE /)"
fi

# --- host-service''')
rep('\tlinks_before="$(drive_links)"\n\tstamp "assets.start"', '\tif [ -z "${SUPERSET_OVERLAY_INNER:-}" ]; then\n\tlinks_before="$(drive_links)"\n\tstamp "assets.start"')
rep('\t[ "$(drive_links)" = "$links_before" ] || link_agents\n', '\t[ "$(drive_links)" = "$links_before" ] || link_agents\n\tfi\n')
open(p, "w").write(s)
print("patched")
