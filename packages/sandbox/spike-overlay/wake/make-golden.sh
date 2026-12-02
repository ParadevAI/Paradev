# Run as root on a fork of the golden: bake the overlay prototype in, as a release would.
set -e
install -m 0755 /tmp/spike-ovl /usr/local/bin/superset-overlay-root
python3 -I /tmp/patch-boot.py /usr/local/bin/superset-boot
bash -n /usr/local/bin/superset-boot && echo "runner ok: $(grep -c SUPERSET_OVERLAY_INNER /usr/local/bin/superset-boot) overlay lines"
sync
