# realistic.sh A|C: make the workspace look used: a full bun install and a full typecheck, as the user.
L="$1"
cat > /run/realistic-inner.sh <<'EOF'
cd /workspace; export PATH=$HOME/.bun/bin:/usr/local/bin:/usr/bin:/bin
s=$(date +%s); rm -rf node_modules && bun install --frozen-lockfile > /tmp/ri.log 2>&1; echo "bun install exit=$? $(( $(date +%s)-s ))s $(tail -1 /tmp/ri.log)"
s=$(date +%s); bun run typecheck > /tmp/tc.log 2>&1; echo "typecheck exit=$? $(( $(date +%s)-s ))s $(grep -E 'Tasks:' /tmp/tc.log | tail -1)"
du -sh /workspace/node_modules 2>/dev/null | cut -f1
EOF
chmod 755 /run/realistic-inner.sh
if [ "$L" = C ]; then superset-overlay-root run runuser -u ubuntu -- env HOME=/home/ubuntu bash /run/realistic-inner.sh
else runuser -u ubuntu -- env HOME=/home/ubuntu bash /run/realistic-inner.sh; fi
echo "root used: $(df -h / | tail -1 | awk '{print $3}')  drive used: $(df -h /mnt/superset-drive 2>/dev/null | tail -1 | awk '{print $3}')"
