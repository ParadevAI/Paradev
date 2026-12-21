#!/bin/bash

case "$1" in
    remove|purge) ;;
    *) exit 0 ;;
esac

# Delete the link to the binary
if type update-alternatives >/dev/null 2>&1; then
    update-alternatives --remove '${executable}' '/opt/${sanitizedProductName}/${executable}'
else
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
