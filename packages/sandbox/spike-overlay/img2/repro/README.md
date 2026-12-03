# Create time from a VCR image: a reproduction

Nothing in here is ours: the images are `ubuntu:24.04` plus random data.

1. `npm i @vercel/sandbox@5.1.0`, then `vercel vcr login docker`.
2. `bash build.sh vcr.vercel.com/<team>/<project>/repro` pushes three images, all zstd, every layer under 2 GiB:
   `1x1600` (1 data layer, 1.7 GB), `3x1600` (3 data layers, 5 GB) and `8x600` (8 data layers, 5 GB).
3. With `VERCEL_TOKEN`, `VERCEL_TEAM_ID` and `VERCEL_PROJECT_ID` set, run each line for each source:

```bash
node create-timing.mjs seq 20 vercel/sandbox/ubuntu sfo1   # managed image
node create-timing.mjs par 5  vercel/sandbox/ubuntu sfo1
node create-timing.mjs seq 20 repro:3x1600 sfo1             # custom image, same for 8x600 and 1x1600
node create-timing.mjs par 5  repro:3x1600 sfo1
sleep 3600; node create-timing.mjs once 1 repro:3x1600 sfo1  # after 1 h idle
```

Each line of output has the time sent, region, image digest, sandbox name, session id, and the times from
send to API `requestedAt`, to VM `startedAt`, to `create()` returning and to the first command finishing.
