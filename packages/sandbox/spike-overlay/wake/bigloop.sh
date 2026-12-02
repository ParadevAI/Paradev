#!/usr/bin/env bash
# bigloop.sh <box> <A|C> <ws> <n> <bundle> [drive]: n x (stop, wake with the production phases).
B=$1; L=$2; WS=$3; N=$4; BUNDLE=$5; D=${6:-}; O=/tmp/ovl/o; export OVL_PREFIX=ovl-big-
for i in $(seq 1 "$N"); do
  echo "STOP $i $($O stop "$B")"
  [ -n "$D" ] && echo "DETACH $i $($O drive-wait-detach "$D")"
  echo "WAKE $i $($O wake2 "$B" wake --layout "$L" --ws "$WS" --bundle "$BUNDLE" 2>&1 | tail -1)"
done
