#!/bin/bash

# Delete the link to the binary
if type update-alternatives >/dev/null 2>&1; then
    update-alternatives --remove '${executable}' '/usr/bin/${executable}'
else
    rm -f '/usr/bin/${executable}'
fi

APPARMOR_PROFILE_DEST="/etc/apparmor.d/$DPKG_MAINTSCRIPT_PACKAGE"

# Remove apparmor profile.
if [ -n "$DPKG_MAINTSCRIPT_PACKAGE" ] && [ -f "$APPARMOR_PROFILE_DEST" ]; then
  rm -f "$APPARMOR_PROFILE_DEST"
fi

if [ -n "$DPKG_MAINTSCRIPT_PACKAGE" ]; then
  rm -f "/usr/bin/$DPKG_MAINTSCRIPT_PACKAGE-desktop"
fi
