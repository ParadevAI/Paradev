# syntax=docker/dockerfile:1.7
# An environment image FROM the base image by digest. Layers, least to most often changed:
# overlay tools | 4 dependency parts (bun cache + every node_modules, < 2 GB compressed each) | checkout | postinstall output.
ARG BASE=scratch

FROM ${BASE} AS deps
USER root
RUN install -d -o ubuntu -g ubuntu /workspace /parts
USER ubuntu
ENV HOME=/home/ubuntu CI=1
WORKDIR /workspace
# Only what the install reads: manifests, the lockfile, bunfig and patches. A source change keeps this stage cached.
COPY --chown=ubuntu:ubuntu manifests/ /workspace/
COPY split.py /tmp/split.py
# One RUN: a directory from an earlier layer cannot be renamed (EXDEV), so the split has to happen where the install wrote.
RUN bun install --frozen-lockfile --ignore-scripts 2>&1 | tail -1 && python3 -I /tmp/split.py /workspace /home/ubuntu /parts 4 5500000000

FROM ${BASE}
USER root
COPY --chmod=0755 spike-ovl /usr/local/bin/superset-overlay-root
COPY patch-boot.py /tmp/patch-boot.py
RUN python3 -I /tmp/patch-boot.py /usr/local/bin/superset-boot && rm /tmp/patch-boot.py && install -d -o ubuntu -g ubuntu /workspace
COPY --from=deps --chown=ubuntu:ubuntu /parts/1/home/ /home/ubuntu/
COPY --from=deps --chown=ubuntu:ubuntu /parts/2/home/ /home/ubuntu/
COPY --from=deps --chown=ubuntu:ubuntu /parts/3/home/ /home/ubuntu/
COPY --from=deps --chown=ubuntu:ubuntu /parts/4/home/ /home/ubuntu/
COPY --from=deps --chown=ubuntu:ubuntu /parts/1/ws/ /workspace/
COPY --from=deps --chown=ubuntu:ubuntu /parts/2/ws/ /workspace/
COPY --from=deps --chown=ubuntu:ubuntu /parts/3/ws/ /workspace/
COPY --from=deps --chown=ubuntu:ubuntu /parts/4/ws/ /workspace/
COPY --chown=ubuntu:ubuntu src/ /workspace/
USER ubuntu
ENV HOME=/home/ubuntu
RUN cd /workspace && CI=1 bun run postinstall 2>&1 | tail -2
USER root
