# bloat.sh A|C: as root. Write 30 GB of random data to the workspace's disk, then delete it.
# A: the root disk (lands in every snapshot). C: inside the overlay, so it lands in the upper on the drive.
L="$1"; GB="${2:-30}"
body='mkdir -p /var/tmp/bloat && for i in $(seq 1 GBN); do head -c 1G /dev/urandom > /var/tmp/bloat/f$i & [ $((i % 6)) = 0 ] && wait; done; wait; sync; du -sh /var/tmp/bloat; rm -rf /var/tmp/bloat; sync; df -h / | tail -1'; body="${body//GBN/$GB}"
s=$(date +%s)
if [ "$L" = C ]; then superset-overlay-root run bash -c "$body"; else bash -c "$body"; fi
echo "bloat $L took $(( $(date +%s) - s ))s; root disk: $(df -h --output=size,used / | tail -1)"
uname -r
