#!/bin/bash

command_path='/usr/bin/${executable}'
command_target='/opt/${sanitizedProductName}/${executable}'
if [ "$DPKG_MAINTSCRIPT_PACKAGE" = paradev-canary ] &&
    [ "$(readlink /usr/bin/superset)" = '/opt/${sanitizedProductName}/superset' ]; then
    rm -f /usr/bin/superset
fi
if type update-alternatives >/dev/null 2>&1; then
    if [ "$DPKG_MAINTSCRIPT_PACKAGE" = paradev-canary ] &&
        { [ ! -L /usr/bin/superset ] || [ "$(readlink /usr/bin/superset)" = /etc/alternatives/superset ]; }; then
        update-alternatives --remove superset '/opt/${sanitizedProductName}/superset'
    fi
    if { [ ! -e "$command_path" ] && [ ! -L "$command_path" ]; } ||
        [ "$(readlink "$command_path")" = '/etc/alternatives/${executable}' ]; then
        update-alternatives --install "$command_path" '${executable}' "$command_target" 100
    fi
else
    if [ ! -e "$command_path" ] && [ ! -L "$command_path" ]; then
        ln -sT "$command_target" "$command_path"
    fi
fi

# Check if user namespaces are supported by the kernel and working with a quick test:
if ! { [[ -L /proc/self/ns/user ]] && unshare --user true; }; then
    # Use SUID chrome-sandbox only on systems without user namespaces:
    chmod 4755 '/opt/${sanitizedProductName}/chrome-sandbox' || true
else
    chmod 0755 '/opt/${sanitizedProductName}/chrome-sandbox' || true
fi

if hash update-mime-database 2>/dev/null; then
    update-mime-database /usr/share/mime || true
fi

if hash update-desktop-database 2>/dev/null; then
    update-desktop-database /usr/share/applications || true
fi

# Install apparmor profile. (Ubuntu 24+)
# First check if the version of AppArmor running on the device supports our profile.
# This is in order to keep backwards compatibility with Ubuntu 22.04 which does not support abi/4.0.
# In that case, we just skip installing the profile since the app runs fine without it on 22.04.
#
# Those apparmor_parser flags are akin to performing a dry run of loading a profile.
# https://wiki.debian.org/AppArmor/HowToUse#Dumping_profiles
#
# Unfortunately, at the moment AppArmor doesn't have a good story for backwards compatibility.
# https://askubuntu.com/questions/1517272/writing-a-backwards-compatible-apparmor-profile
if [ -n "$DPKG_MAINTSCRIPT_PACKAGE" ] && apparmor_status --enabled > /dev/null 2>&1; then
  APPARMOR_PROFILE_SOURCE='/opt/${sanitizedProductName}/resources/apparmor-profile'
  APPARMOR_PROFILE_TARGET="/etc/apparmor.d/$DPKG_MAINTSCRIPT_PACKAGE"
  if apparmor_parser --skip-kernel-load --debug "$APPARMOR_PROFILE_SOURCE" > /dev/null 2>&1; then
    cp -f "$APPARMOR_PROFILE_SOURCE" "$APPARMOR_PROFILE_TARGET"

    # Updating the current AppArmor profile is not possible and probably not meaningful in a chroot'ed environment.
    # Use cases are for example environments where images for clients are maintained.
    # There, AppArmor might correctly be installed, but live updating makes no sense.
    if ! { [ -x '/usr/bin/ischroot' ] && /usr/bin/ischroot; } && hash apparmor_parser 2>/dev/null; then
      # Extra flags taken from dh_apparmor:
      # > By using '-W -T' we ensure that any abstraction updates are also pulled in.
      # https://wiki.debian.org/AppArmor/Contribute/FirstTimeProfileImport
      apparmor_parser --replace --write-cache --skip-read-cache "$APPARMOR_PROFILE_TARGET"
    fi
  else
    echo "Skipping the installation of the AppArmor profile as this version of AppArmor does not seem to support the bundled profile"
  fi
fi

if [ -n "$DPKG_MAINTSCRIPT_PACKAGE" ]; then
    launcher="/usr/bin/$DPKG_MAINTSCRIPT_PACKAGE-desktop"
    target='/opt/${sanitizedProductName}/${executable}'
    previous=$(readlink "$launcher" || true)
    if [ "$DPKG_MAINTSCRIPT_PACKAGE" = paradev-canary ] && [ "$previous" = '/opt/${sanitizedProductName}/superset' ]; then
        ln -sfT "$target" "$launcher"
    elif [ "$previous" != "$target" ]; then
        ln -sT "$target" "$launcher"
    fi
fi
