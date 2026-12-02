#!/usr/bin/env bash
# capture.sh: as root on a box created from the base image. Runs the checkout and [install] in an overlay
# whose lower is this root, so the upper is exactly the filesystem delta, then writes it as OCI layers.
set -euo pipefail
C=/mnt/cap; M=/mnt/merged; OUT=/var/tmp/layers
mkdir -p "$C" "$M" "$OUT"
[ -f /var/tmp/cap.img ] || { truncate -s 40G /var/tmp/cap.img; mkfs.ext4 -q -F /var/tmp/cap.img; }
mountpoint -q "$C" || mount -o loop,noatime /var/tmp/cap.img "$C"
mkdir -p "$C/upper" "$C/work"
# Plain upper for OCI: no redirect or metacopy xattrs, whole files only.
mount -t overlay overlay -o "lowerdir=/,upperdir=$C/upper,workdir=$C/work,index=off,redirect_dir=off,metacopy=off" "$M"
for d in proc sys dev; do mount --rbind "/$d" "$M/$d"; done
mount --bind /etc/resolv.conf "$M/etc/resolv.conf"
s=$(date +%s)
install -m 0755 /tmp/imgctx/spike-ovl "$M/usr/local/bin/superset-overlay-root"
cp /tmp/imgctx/patch-boot.py "$M/tmp/patch-boot.py"
chroot "$M" python3 -I /tmp/patch-boot.py /usr/local/bin/superset-boot; rm "$M/tmp/patch-boot.py"
install -d -o ubuntu -g ubuntu "$M/workspace"
chroot "$M" runuser -u ubuntu -- env -i HOME=/home/ubuntu USER=ubuntu PATH=/home/ubuntu/.bun/bin:/usr/local/bin:/usr/bin:/bin bash -c \
	'git clone -q --depth 1 --single-branch --branch main https://github.com/paradevai/paradev.git /workspace && cd /workspace && bun install --frozen-lockfile 2>&1 | tail -2'
echo "install: $(( $(date +%s) - s ))s"
umount -R "$M/proc" "$M/sys" "$M/dev"; umount "$M/etc/resolv.conf"; umount "$M"
echo "upper: $(du -sh "$C/upper" | cut -f1), entries $(find "$C/upper" | wc -l)"
s=$(date +%s)
python3 -I /tmp/imgctx/oci-layers.py "$C/upper" "$OUT"
echo "layers: $(( $(date +%s) - s ))s"
