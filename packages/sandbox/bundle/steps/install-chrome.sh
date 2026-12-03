#!/usr/bin/env bash
# Unpacks the pinned Chrome from the deb sync-assets staged, without dpkg, so
# a release never writes /var/lib/dpkg. Its libraries are in the image's
# desktop.Aptfile. Re-runs only when the chrome row's sha moves.
set -euo pipefail
. /etc/superset/contract.sh
deb="$(ls "${SUPERSET_MEDIA_DIR}"/google-chrome-*.deb | head -1)"
[ -f "$deb" ] || { echo "no Chrome deb under ${SUPERSET_MEDIA_DIR}" >&2; exit 1; }
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
dpkg-deb -x "$deb" "$tmp"
missing="$(ldd "$tmp/opt/google/chrome/chrome" | grep 'not found' || true)"
[ -z "$missing" ] || { echo "Chrome needs libraries the image lacks: ${missing}" >&2; exit 1; }
rm -rf /opt/google/chrome
install -d /opt/google
mv "$tmp/opt/google/chrome" /opt/google/chrome
chmod 4755 /opt/google/chrome/chrome-sandbox
ln -sfn /opt/google/chrome/google-chrome /usr/bin/google-chrome-stable
cp "$tmp"/usr/share/applications/*.desktop /usr/share/applications/
for size in 16 24 32 48 64 128 256; do
	install -D -m 0644 "/opt/google/chrome/product_logo_${size}.png" "/usr/share/icons/hicolor/${size}x${size}/apps/google-chrome.png"
done
gtk-update-icon-cache -qf /usr/share/icons/hicolor
google-chrome-stable --version
