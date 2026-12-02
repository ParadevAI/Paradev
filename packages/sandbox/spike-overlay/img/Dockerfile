# An environment image: our base image, the overlay prototype, the checkout and the result of [install].
ARG BASE=scratch
FROM ${BASE}
USER root
COPY --chmod=0755 spike-ovl /usr/local/bin/superset-overlay-root
COPY patch-boot.py /tmp/patch-boot.py
RUN python3 -I /tmp/patch-boot.py /usr/local/bin/superset-boot && rm /tmp/patch-boot.py \
 && install -d -o ubuntu -g ubuntu /workspace
USER ubuntu
ENV HOME=/home/ubuntu
RUN git clone -q --depth 1 --single-branch --branch main https://github.com/paradevai/paradev.git /workspace \
 && cd /workspace && bun install --frozen-lockfile 2>&1 | tail -2
USER root
