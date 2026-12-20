#!/usr/bin/env bash
set -euo pipefail
case $1 in
  stable) pkg=paradev-bin ;;
  canary) pkg=paradev-canary-bin ;;
  *) exit 1 ;;
esac
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
umask 077
printf '%s\n' "${AUR_SSH_KEY:?}" > "$work/key"
printf '%s\n' "${AUR_KNOWN_HOSTS:?}" > "$work/hosts"
unset AUR_SSH_KEY AUR_KNOWN_HOSTS
export GIT_SSH_COMMAND="ssh -i '$work/key' -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile='$work/hosts'"
git clone "ssh://aur@aur.archlinux.org/$pkg.git" "$work/pkg"
cp "$2/$1/aur/"{PKGBUILD,.SRCINFO} "$work/pkg/"
cd "$work/pkg"
git add PKGBUILD .SRCINFO
if git diff --cached --quiet; then exit 0; fi
git -c user.name=Paradev -c user.email=support@paradev.com commit -m "Update $pkg to $3"
git push origin HEAD:master
