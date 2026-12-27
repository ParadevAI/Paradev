#!/usr/bin/env bash
set -euo pipefail
umask 022

case "$(uname -m)" in
	x86_64)
		host=x86_64
		checksum=494554fc9105c0bcea5c5e8e6cb9b4ac155ff5b22f27501c9e9e8d8803ca1c15
		;;
	aarch64)
		host=arm64
		checksum=c8fbda66464c76d0dff238ac6edbca5d818c14b333a10611f7dd9a492b7cefde
		;;
	*) echo "Unsupported nFPM host: $(uname -m)" >&2; exit 1 ;;
esac

case "${1:-$host}" in
	x64|x86_64) arch=amd64; unpacked=release/linux-unpacked; machine=X86-64 ;;
	arm64|aarch64) arch=arm64; unpacked=release/linux-arm64-unpacked; machine=AArch64 ;;
	*) echo "Unsupported Linux target: $1" >&2; exit 1 ;;
esac
test -x "$unpacked/superset"
LC_ALL=C readelf -h "$unpacked/superset" | grep -E "Machine:.*$machine"
for image in release/*.AppImage; do
	[[ -f $image ]] || continue
	dynamic=$(LC_ALL=C readelf -d "$image")
	if [[ $dynamic == *'(NEEDED)'* ]]; then
		echo "Expected a self-contained AppImage runtime in $image" >&2
		exit 1
	fi
done

work=$(mktemp -d release/.nfpm.XXXXXXXX)
trap 'rm -rf "$work"' EXIT
version=2.49.2
curl --fail --silent --show-error --location --retry 3 \
	"https://github.com/goreleaser/nfpm/releases/download/v$version/nfpm_${version}_Linux_$host.tar.gz" -o "$work/nfpm.tar.gz"
echo "$checksum  $work/nfpm.tar.gz" | sha256sum --check
tar -xzf "$work/nfpm.tar.gz" -C "$work" nfpm

# electron-builder leaves a deb marker in linux-unpacked. Unlink the hard link before replacing it.
cp -al "$unpacked" "$work/app"
rm -f "$work/app/resources/package-type"
bun scripts/linux-packages/config.ts "$work" "$arch"
for target in rpm archlinux; do
	if [[ $target == rpm ]]; then
		printf rpm > "$work/app/resources/package-type"
	else
		printf pacman > "$work/app/resources/package-type"
	fi
	"$work/nfpm" package --packager "$target" --config "$work/$target.json" --target "$work/"
done
mv "$work"/*.rpm "$work"/*.pkg.tar.zst release/
