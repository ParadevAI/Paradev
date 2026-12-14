#!/usr/bin/env bash
# Chrome's desktop entry and wrappers. The two profiles it opens are in the
# home seed. Runs after install-chrome: the deb ships google-chrome.desktop
# and overwrites the patch.
set -euo pipefail
[ -x /usr/bin/google-chrome-stable ] || { echo "Chrome is not installed" >&2; exit 1; }

# The dock and xdg-open go through the wrapper, which owns the flags.
desktop=/usr/share/applications/google-chrome.desktop
if [ -f "$desktop" ]; then
	sed -i -E "s|^Exec=/usr/bin/google-chrome-stable( .*)?( %U)?$|Exec=/usr/local/bin/google-chrome %U|" "$desktop"
fi
update-alternatives --install /usr/bin/x-www-browser x-www-browser /usr/local/bin/google-chrome 300
update-alternatives --install /usr/bin/gnome-www-browser gnome-www-browser /usr/local/bin/google-chrome 300
