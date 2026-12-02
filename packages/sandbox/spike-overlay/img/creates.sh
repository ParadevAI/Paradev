#!/usr/bin/env bash
# creates.sh <kind I|G> <region> <n> <tag> [image-ref]: n fresh creates with the production phases, each box deleted after.
# I: Sandbox.create from the environment image. G: a fork of the internal golden (today's create).
K=$1; R=$2; N=$3; TAG=$4; IMG=${5:-}; O=/tmp/ovl/o; export OVL_PREFIX=img-spike-; cd /workspace/packages/sandbox
BUNDLE=c3d3b5907f1146a51a0e9698be890e56564593c105f0589a622a3085488958f1
for i in $(seq 1 "$N"); do
  B=img-spike-$TAG-$i; WS=8b2c0d2e-0b1a-4c3d-9e8f-$(printf '%012d' "$i")
  if [ "$K" = I ]; then src=(--layout I --image "$IMG"); elif [ "$K" = S ]; then src=(--layout I --snapshot "$IMG"); else src=(--layout A --golden env-internal-mx5x0b8c); fi
  echo "WAKE $i $($O wake2 "$B" create "${src[@]}" --region "$R" --expire-ms 0 --ws "$WS" --bundle "$BUNDLE" 2>&1 | tail -1)"
  $O delete "$B" > /dev/null 2>&1 || echo "DELETE-FAILED $B"
done
