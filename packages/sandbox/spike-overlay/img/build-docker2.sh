# build-docker.sh <registry prefix> <tag>: as root in a box where dockerd runs and docker is logged in to VCR.
set -euo pipefail
P="$1"; T="$2"; cd /tmp/imgctx
s=$(date +%s)
docker buildx build --platform linux/amd64 --network host --progress plain -f "${DOCKERFILE:-Dockerfile}" \
  --build-arg BASE="$P/superset-hostsvc@sha256:372f39eb43e859bfc53bd9abb46fb2ba960b24d5793d73595ee5eecc268c2505" \
  --output "type=image,name=$P/img-spike-env:$T,push=true,oci-mediatypes=true,compression=zstd,compression-level=3,force-compression=true" . > /var/tmp/build.log 2>&1 || { tail -30 /var/tmp/build.log; exit 1; }
echo "build+push ${T}: $(( $(date +%s) - s ))s"
grep -E "^#[0-9]+ (DONE|\[)|pushing|exporting|writing image|naming|resolve" /var/tmp/build.log | grep -E "DONE [0-9.]+s|exporting layers|pushing layers|manifest" | tail -12
