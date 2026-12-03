// pr4-accept.mjs: the real-box acceptance of overlay-slice PR 4 (claim files into the overlay). Spike only, not product code.
// Same harness as pr3-accept.mjs; PR3 points at the PR 4 worktree.
// node pr3-accept.mjs golden|create|crash|wake|plain|check|cleanup ; state in $OUT/state.json, one JSON line per step.
// Needs VERCEL_TOKEN, VERCEL_ORG_ID, PR3 (the PR 3 worktree), BUNDLE (released bundle sha). Every resource is ovl-slice-*.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { Sandbox } from "@vercel/sandbox";
import { Drive } from "@vercel/drives";

const creds = { token: process.env.VERCEL_TOKEN, teamId: process.env.VERCEL_ORG_ID, projectId: process.env.PROJECT ?? process.env.VERCEL_SANDBOX_PROJECT_ID };
const OUT = process.env.OUT ?? ".", STATE = `${OUT}/state.json`;
const st = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
const save = () => writeFileSync(STATE, JSON.stringify(st, null, 1));
const BUNDLE = process.env.BUNDLE, PR3 = process.env.PR3;
const AGENTS = `agent-tools-sfo1-${BUNDLE.slice(0, 12)}`;
const WS = "6f1c0d2e-0b1a-4c3d-9e8f-0000000051ce", SECRET = "ovl-slice-secret";
const REPO = { url: "https://github.com/octocat/Hello-World.git", branch: "ovl-slice", baseBranch: "master", path: "hello" };
const t0 = Date.now(), ms = () => Date.now() - t0;
const out = (o) => console.log(JSON.stringify({ step: process.argv[2], at: new Date().toISOString(), ...o }));
const sh = async (box, script, sudo = true) => { const c = await box.runCommand({ cmd: "bash", args: ["-c", script], sudo }); return { code: c.exitCode, out: (await c.stdout()) + (await c.stderr()) }; };
const inside = (box, script) => sh(box, `echo ${Buffer.from(script).toString("base64")} | base64 -d | superset-overlay-root run runuser -u ubuntu -- bash -l`);
const scripts = (overlay) => [
	{ path: "/tmp/superset-boot", content: readFileSync(`${PR3}/packages/sandbox/bundle/rootfs/usr/local/bin/superset-boot`) },
	{ path: "/tmp/superset-overlay-root", content: readFileSync(`${PR3}/packages/sandbox/bundle/rootfs/usr/local/bin/superset-overlay-root`) },
	{ path: "/tmp/superset-claim-files", content: readFileSync(`${PR3}/packages/sandbox/bundle/rootfs/usr/local/bin/superset-claim-files`) },
];
const conf = (overlay) => Buffer.from([
	"SUPERSET_SANDBOX_CONTRACT='1'", `SUPERSET_BUNDLE_SHA='${BUNDLE}'`, "SUPERSET_API_URL='https://api.example.invalid'",
	`SUPERSET_SANDBOX_WORKSPACE_ID='${WS}'`, "SUPERSET_SANDBOX_ORGANIZATION_ID='a1b2c3d4-0000-4000-8000-000000000000'",
	`SUPERSET_SANDBOX_REPOSITORIES='${JSON.stringify([REPO])}'`, "SUPERSET_SANDBOX_IMAGE_TAG='ovl-slice'", "SUPERSET_SANDBOX_PROVIDER='vercel'",
	...(overlay ? ["SUPERSET_SANDBOX_OVERLAY='1'"] : []), "",
].join("\n"));

// The PR's scripts go on the lower; the contract gains the drive path, as PR 1 renders it.
async function install(box) {
	await box.writeFiles(scripts());
	return sh(box, "install -m 0755 /tmp/superset-boot /tmp/superset-overlay-root /tmp/superset-claim-files /usr/local/bin/ && printf \"%s\\n\" \"SUPERSET_WORKSPACE_DRIVE_DIR='/mnt/superset-drive'\" \"SUPERSET_CLAIM_STAGING_DIR='/etc/superset/claim'\" >> /etc/superset/contract.sh");
}

const stage = (box, tag) => box.writeFiles([
	{ path: "/etc/superset/claim/home/ubuntu/.codex/auth.json", content: Buffer.from(JSON.stringify({ auth_mode: "apikey", OPENAI_API_KEY: "placeholder", tag })), mode: 0o644 },
	{ path: "/etc/superset/claim/etc/codex/config.toml", content: Buffer.from(`# managed ${tag}\n`), mode: 0o644 },
	{ path: "/etc/superset/environment.toml", content: Buffer.from(`tag = "${tag}"\n`), mode: 0o644 },
]);
const look = (box) => inside(box, "stat -c '%n %U %a %Y' ~/.codex/auth.json /etc/codex/config.toml ~/.codex/config.toml 2>&1; cat ~/.codex/auth.json; echo; cat /etc/codex/config.toml /etc/superset/environment.toml; cat ~/.codex/config.toml 2>/dev/null");
async function boot(box, overlay) {
	const m = {}; const s = Date.now(); const mark = (k) => (m[k] = Date.now() - s);
	if (overlay) await stage(box, process.env.TAG ?? "boot");
	await box.writeFiles([{ path: "/etc/superset/sandbox.conf", content: conf(overlay) }]); mark("conf");
	await box.runCommand({ cmd: "sudo", args: ["--preserve-env=HOST_SERVICE_SECRET", "/usr/local/bin/superset-boot"], detached: true, env: { HOST_SERVICE_SECRET: SECRET } }); mark("start_boot");
	const url = box.domain(4879), auth = { authorization: `Bearer ${SECRET}`, "content-type": "application/json" };
	for (;;) { if ((await fetch(`${url}/trpc/health.check`, { signal: AbortSignal.timeout(5000) }).then((r) => r.status).catch(() => 0)) === 200) break; if (Date.now() - s > 180_000) throw new Error("host-service never answered"); await new Promise((r) => setTimeout(r, 100)); }
	mark("host_answers");
	await fetch(`${url}/trpc/sandbox.setEnvironment`, { method: "POST", headers: auth, body: JSON.stringify({ json: { variables: {} } }) }); mark("settle");
	const tid = crypto.randomUUID();
	for (;;) { const r = await fetch(`${url}/trpc/terminal.createSession`, { method: "POST", headers: auth, body: JSON.stringify({ json: { workspaceId: WS, terminalId: tid, initialCommand: "echo TERM-$(findmnt -no FSTYPE /)" } }) }); if (r.ok) break; if (Date.now() - s > 180_000) throw new Error(`terminal never opened ${r.status}`); await new Promise((r) => setTimeout(r, 200)); }
	let root = null;
	for (;;) { const q = encodeURIComponent(JSON.stringify({ json: { workspaceId: WS, terminalId: tid } })); const t = (await (await fetch(`${url}/trpc/terminal.snapshot?input=${q}`, { headers: auth })).text()).replace(/echo TERM-\$\(findmnt[^)]*\)/g, ""); const mm = /TERM-(overlay|xfs|ext4)/.exec(t); if (mm) { root = mm[1]; break; } if (Date.now() - s > 180_000) throw new Error("terminal printed nothing"); await new Promise((r) => setTimeout(r, 100)); }
	mark("first_terminal");
	const log = (await sh(box, "cat /var/log/superset/boot.log")).out.trim().split("\n");
	let start = 0; log.forEach((l, i) => { if (/ boot\.start /.test(l)) start = i; });
	const b0 = Number(log[start].split(" ")[0]); const stamps = {};
	for (const l of log.slice(start)) { const [at, ph] = l.split(" "); if (ph && !(ph in stamps)) stamps[ph] = Number(at) - b0; }
	return { m, root, stamps, checkout: log.slice(start).filter((l) => / checkout\.|overlay\.|boot\.refused/.test(l)).map((l) => l.split(" ").slice(1).join(" ")) };
}

async function waitStopped(name, prev) {
	for (let i = 0; i < 120; i++) { const b = await Sandbox.get({ ...creds, name, resume: false }); if (b.status === "stopped" && (!prev || b.currentSnapshotId !== prev)) return b; await new Promise((r) => setTimeout(r, 2000)); }
	throw new Error("never stopped");
}

const wsMounts = () => ({ "/opt/agents": { drive: AGENTS, mode: "snapshot" }, "/mnt/superset-drive": { drive: "ovl-slice-d4", mode: "read-write" } });

switch (process.argv[2]) {
	case "golden": {
		const box = await Sandbox.create({ ...creds, name: "ovl-slice-g4", image: process.env.IMAGE ?? "superset-hostsvc", region: "sfo1", persistent: true, snapshotExpiration: 3 * 86400_000, keepLastSnapshots: { count: 1 }, timeout: 20 * 60_000, resources: { vcpus: 8 }, ports: [4879], mounts: { "/opt/agents": { drive: AGENTS, mode: "snapshot" } }, tags: { spike: "ovl-slice" } });
		const tools = await sh(box, "for t in mkfs.ext4 e2fsck python3 unshare nsenter findmnt losetup mountpoint; do printf '%s=%s ' $t $(command -v $t || echo MISSING); done; cat /opt/superset/bundle/current.bundle-hash");
		const inst = await install(box);
		const clone = await sh(box, `install -d -o ubuntu -g ubuntu /workspace && runuser -u ubuntu -- git clone -q --depth 1 --branch ${REPO.baseBranch} ${REPO.url} /workspace/${REPO.path} && rm -rf /var/lib/superset/checkouts && echo cloned`);
		const prev = box.currentSnapshotId; await box.stop();
		const g = await waitStopped("ovl-slice-g4", prev);
		st.golden = g.currentSnapshotId; save();
		out({ tools: tools.out, install: inst, clone: clone.out.trim(), ms: ms() });
		break;
	}
	case "create": {
		if (!st.golden) throw new Error("no golden snapshot in state.json; run golden first");
		const d = await Drive.getOrCreate({ ...creds, name: "ovl-slice-d4", region: "sfo1" });
		const s = Date.now();
		const box = await Sandbox.create({ ...creds, name: "ovl-slice-w4", source: { type: "snapshot", snapshotId: st.golden }, region: "sfo1", persistent: false, timeout: 30 * 60_000, resources: { vcpus: 8 }, ports: [4879], mounts: wsMounts(), tags: { spike: "ovl-slice" } });
		const created = Date.now() - s;
		const b = await boot(box, true);
		out({ drive: d.name, provider_create_ms: created, create_to_first_terminal_ms: created + b.m.first_terminal, ...b });
		break;
	}
	case "write": {
		const box = await Sandbox.get({ ...creds, name: "ovl-slice-w4" });
		const r = await inside(box, `cd /workspace/hello && echo "line $(date +%s%N)" >> README && git -c user.email=s@x -c user.name=s commit -qam "ovl-slice $(date +%s)" && git rev-parse HEAD > ~/expected-head && echo keep > ~/keep.txt && echo gone > /tmp/should-go && sync && cat ~/expected-head`);
		out(r);
		break;
	}
	case "crash": {
		const box = await Sandbox.get({ ...creds, name: "ovl-slice-w4" });
		// The last write is not synced on purpose: rename-over-file after a crash is what nodelalloc protects.
		const w = await inside(box, `cd /workspace/hello && echo "unsynced $(date +%s%N)" >> README && git -c user.email=s@x -c user.name=s commit -qam unsynced && git rev-parse HEAD`);
		await box.runCommand({ cmd: "bash", args: ["-c", "sleep 1; echo b > /proc/sysrq-trigger"], sudo: true, detached: true }).catch(() => {});
		await new Promise((r) => setTimeout(r, 4000));
		const probe = await sh(box, "echo alive").catch((e) => ({ err: String(e).slice(0, 120) }));
		const s = Date.now(); await box.stop().catch((e) => out({ stop_error: String(e).slice(0, 200) }));
		await waitStopped("ovl-slice-w4");
		out({ unsynced_head: w.out.trim(), after_crash: probe, stop_ms: Date.now() - s });
		break;
	}
	case "wake": {
		const s = Date.now();
		const box = await Sandbox.get({ ...creds, name: "ovl-slice-w4", resume: false });
		await box.update({ networkPolicy: "allow-all" });
		const resumed = Date.now() - s;
		const b = await boot(box, true);
		const c = await inside(box, `cd /workspace/hello && git fsck --full 2>&1 | tail -3; echo FSCK=$?; echo HEAD=$(git rev-parse HEAD); echo EXPECTED=$(cat ~/expected-head); git log --oneline -3; cat ~/keep.txt; ls -A /tmp | grep -c should-go; findmnt -no FSTYPE,OPTIONS /; df -h / | tail -1`);
		out({ resume_ms: resumed, wake_to_first_terminal_ms: resumed + b.m.first_terminal, ...b, check: c.out });
		break;
	}
	case "claim": {
		const box = await Sandbox.get({ ...creds, name: "ovl-slice-w4" });
		const before = await look(box);
		await inside(box, `echo 'model = "user-own"' > ~/.codex/config.toml`);
		await stage(box, "reapplied");
		const s = Date.now();
		const r1 = await sh(box, "superset-overlay-root run /usr/local/bin/superset-claim-files; echo rc=$?");
		const ms1 = Date.now() - s;
		const r2 = await sh(box, "superset-overlay-root run /usr/local/bin/superset-claim-files; echo rc=$?");
		out({ before: before.out, first_apply: r1.out, first_apply_ms: ms1, second_apply: r2.out, after: (await look(box)).out });
		break;
	}
	case "look": {
		const box = await Sandbox.get({ ...creds, name: "ovl-slice-w4" });
		const log = await sh(box, "grep -E ' (overlay|host)\\.(inside|claim|exec|ready)' /var/log/superset/boot.log | tail -5; grep claim-files /var/log/superset/boot.log | tail -4");
		out({ files: (await look(box)).out, order: log.out });
		break;
	}
	case "check": {
		const box = await Sandbox.get({ ...creds, name: "ovl-slice-w4" });
		out(await inside(box, `cd /workspace/hello && git fsck --full; echo FSCK=$?; echo HEAD=$(git rev-parse HEAD) EXPECTED_AT_LEAST=$(cat ~/expected-head); git status --short | head; git log --oneline -3; cat ~/keep.txt; ls -A /tmp | grep -c should-go`));
		break;
	}
	case "stop": {
		const box = await Sandbox.get({ ...creds, name: process.argv[3] ?? "ovl-slice-w4", resume: false });
		const s = Date.now(); await box.stop(); await waitStopped(box.name);
		out({ stop_ms: Date.now() - s });
		break;
	}
	case "plain": {
		// Same scripts, no overlay flag and no drive: the boot must be today's.
		const s = Date.now();
		const box = await Sandbox.create({ ...creds, name: "ovl-slice-p4", source: { type: "snapshot", snapshotId: st.golden }, region: "sfo1", persistent: false, timeout: 15 * 60_000, resources: { vcpus: 8 }, ports: [4879], mounts: { "/opt/agents": { drive: AGENTS, mode: "snapshot" } }, tags: { spike: "ovl-slice" } });
		const created = Date.now() - s;
		const b = await boot(box, false);
		const again = await sh(box, "/usr/local/bin/superset-boot; echo rc=$?; tail -2 /var/log/superset/boot.log", true);
		const run = await sh(box, "superset-overlay-root status; ls /mnt/superset-drive 2>&1 | head -1");
		out({ provider_create_ms: created, ...b, second_boot: again.out, overlay_status: run.out });
		break;
	}
	case "refuse": {
		// Overlay flag but no drive: the boot refuses.
		const box = await Sandbox.create({ ...creds, name: "ovl-slice-r4", source: { type: "snapshot", snapshotId: st.golden }, region: "sfo1", persistent: false, timeout: 10 * 60_000, resources: { vcpus: 2 }, mounts: { "/opt/agents": { drive: AGENTS, mode: "snapshot" } }, tags: { spike: "ovl-slice" } });
		await box.writeFiles([{ path: "/etc/superset/sandbox.conf", content: conf(true) }]);
		const r = await sh(box, `HOST_SERVICE_SECRET=x /usr/local/bin/superset-boot; echo rc=$?; grep -E "refused|overlay" /var/log/superset/boot.log | tail -2`);
		out(r);
		break;
	}
	case "cleanup": {
		for (const n of ["ovl-slice-w4", "ovl-slice-p4", "ovl-slice-r4", "ovl-slice-g4"]) {
			try { const b = await Sandbox.get({ ...creds, name: n, resume: false }); await b.delete(); out({ deleted: n }); } catch (e) { out({ skip: n, e: String(e).slice(0, 80) }); }
		}
		for (let i = 0; i < 30; i++) {
			try { const d = await Drive.get({ ...creds, name: "ovl-slice-d4" }); await d.delete(); out({ deleted: "ovl-slice-d4" }); break; } catch (e) { if (/not.?found|404/i.test(String(e))) { out({ gone: "ovl-slice-d4" }); break; } await new Promise((r) => setTimeout(r, 5000)); }
		}
		break;
	}
}
