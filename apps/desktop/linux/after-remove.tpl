#!/bin/bash

case "$1" in
    remove|purge) ;;
    *) exit 0 ;;
esac

# Delete the link to the binary
command_path='/usr/bin/${executable}'
if type update-alternatives >/dev/null 2>&1 &&
    { [ ! -L "$command_path" ] || [ "$(readlink "$command_path")" = '/etc/alternatives/${executable}' ]; }; then
    update-alternatives --remove '${executable}' '/opt/${sanitizedProductName}/${executable}'
fi
if [ "$(readlink '/usr/bin/${executable}')" = '/opt/${sanitizedProductName}/${executable}' ]; then
    rm -f '/usr/bin/${executable}'
fi

APPARMOR_PROFILE_DEST="/etc/apparmor.d/$DPKG_MAINTSCRIPT_PACKAGE"

# Remove apparmor profile.
if [ -n "$DPKG_MAINTSCRIPT_PACKAGE" ] && [ -f "$APPARMOR_PROFILE_DEST" ]; then
  rm -f "$APPARMOR_PROFILE_DEST"
fi

if [ -n "$DPKG_MAINTSCRIPT_PACKAGE" ]; then
  launcher="/usr/bin/$DPKG_MAINTSCRIPT_PACKAGE-desktop"
  if [ "$(readlink "$launcher" || true)" = '/opt/${sanitizedProductName}/${executable}' ]; then
    rm -f "$launcher"
  fi
fi
