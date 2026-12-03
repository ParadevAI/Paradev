#!/usr/bin/env bash
# Renders the desktop templates into /etc/xdg, the defaults XFCE reads under
# a person's own ~/.config, compiles the dock's schema override, and points
# Thunar's launcher at the workspace. Declares every template as an input, so
# a changed number or file re-renders on the next wake.
set -euo pipefail
. /etc/superset/contract.sh
t="$SUPERSET_DESKTOP_TEMPLATES"

render() { # template dest
	sed -e "s|@PANEL_HEIGHT@|28|g" \
		-e "s|@TITLE_FONT@|Inter Bold 10|g" \
		-e "s|@UI_FONT@|Inter 10|g" \
		-e "s|@MONOSPACE_FONT@|JetBrainsMono Nerd Font 10|g" \
		-e "s|@TERMINAL_FONT@|JetBrainsMono Nerd Font 11|g" \
		-e "s|@CURSOR_SIZE@|24|g" \
		"$1" > "$2"
	chmod 0644 "$2"
}

xml=/etc/xdg/xfce4/xfconf/xfce-perchannel-xml
install -d -m 0755 "$xml" /etc/xdg/xfce4/terminal /etc/xdg/autostart
render "$t/xfce4-panel.xml" "$xml/xfce4-panel.xml"
render "$t/xfwm4.xml" "$xml/xfwm4.xml"
render "$t/xsettings.xml" "$xml/xsettings.xml"
render "$t/terminalrc" /etc/xdg/xfce4/terminal/terminalrc
render "$t/autostart/plank.desktop" /etc/xdg/autostart/plank.desktop

glib-compile-schemas /usr/share/glib-2.0/schemas
if [ -f /usr/share/applications/thunar.desktop ]; then
	sed -i -E "s|^Name=Thunar File Manager|Name=Files|; s|^Icon=org.xfce.thunar|Icon=folder|; s|^Exec=thunar %U|Exec=thunar ${SUPERSET_WORKSPACE_DIR}|" /usr/share/applications/thunar.desktop
fi
