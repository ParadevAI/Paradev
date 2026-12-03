// bootfix2-accept.mjs: real-box check of the overlay boot fixes: create, 3 wakes, and a re-boot with a live namespace. Spike only.
// node bootfix2-accept.mjs golden|create|wake|reboot-live|cleanup ; state in $OUT/state.json, one JSON line per step.
// Needs VERCEL_TOKEN, VERCEL_ORG_ID, PR3 (the PR 3 worktree), BUNDLE (released bundle sha). Every resource is ovl-slice-*.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { Sandbox } from "@vercel/sandbox";
import { Drive } from "@vercel/drives";

const creds = { token: process.env.VERCEL_TOKEN, teamId: process.env.VERCEL_ORG_ID, projectId: process.env.PROJECT };
const OUT = process.env.OUT ?? ".", STATE = `${OUT}/state.json`;
const st = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
const save = () => writeFileSync(STATE, JSON.stringify(st, null, 1));
const BUNDLE = process.env.BUNDLE, PR3 = process.env.PR3;
const AGENTS = `agent-tools-sfo1-${BUNDLE.slice(0, 12)}`;
const WS = "6f1c0d2e-0b1a-4c3d-9e8f-0000000062ce", SECRET = "ovl-slice-secret";
const REPO = { url: "https://github.com/octocat/Hello-World.git", branch: "ovl-slice", baseBranch: "master", path: "hello" };
const t0 = Date.now(), ms = () => Date.now() - t0;
const out = (o) => console.log(JSON.stringify({ step: process.argv[2], at: new Date().toISOString(), ...o }));
const sh = async (box, script, sudo = true) => { const c = await box.runCommand({ cmd: "bash", args: ["-c", script], sudo }); return { code: c.exitCode, out: (await c.stdout()) + (await c.stderr()) }; };
const inside = (box, script) => sh(box, `echo ${Buffer.from(script).toString("base64")} | base64 -d | superset-overlay-root run runuser -u ubuntu -- bash -l`);
const scripts = (overlay) => [
	{ path: "/tmp/superset-boot", content: readFileSync(`${PR3}/packages/sandbox/bundle/rootfs/usr/local/bin/superset-boot`) },
	{ path: "/tmp/superset-overlay-root", content: readFileSync(`${PR3}/packages/sandbox/bundle/rootfs/usr/local/bin/superset-overlay-root`) },
];
const conf = (overlay) => Buffer.from([
	"SUPERSET_SANDBOX_CONTRACT='1'", `SUPERSET_BUNDLE_SHA='${BUNDLE}'`, "SUPERSET_API_URL='https://api.example.invalid'",
	`SUPERSET_SANDBOX_WORKSPACE_ID='${WS}'`, "SUPERSET_SANDBOX_ORGANIZATION_ID='a1b2c3d4-0000-4000-8000-000000000000'",
	`SUPERSET_SANDBOX_REPOSITORIES='${JSON.stringify([REPO])}'`, "SUPERSET_SANDBOX_IMAGE_TAG='ovl-slice'", "SUPERSET_SANDBOX_PROVIDER='vercel'",
	...(overlay ? ["SUPERSET_SANDBOX_OVERLAY='1'"] : []), "",
].join("\n"));

// The PR's scripts go on the lower; the contract gains what this PR renders.
const CONTRACT_ADDS = {
	SUPERSET_WORKSPACE_DRIVE_DIR: "/mnt/superset-drive",
	SUPERSET_WORKSPACE_DRIVE_OWNER: "/mnt/superset-drive/owner",
	SUPERSET_OVERLAY_SHARED_DIR: "/etc/superset",
	SUPERSET_OVERLAY_ROOT_COMMAND: "/usr/local/bin/superset-overlay-root",
	SUPERSET_CLAIM_FILES_COMMAND: "/usr/local/bin/superset-claim-files",
};
async function install(box) {
	await box.writeFiles(scripts());
	const adds = Object.entries(CONTRACT_ADDS).map(([k, v]) => `grep -q '^${k}=' /etc/superset/contract.sh || echo "${k}='${v}'" >> /etc/superset/contract.sh`).join("; ");
	return sh(box, `install -m 0755 /tmp/superset-boot /tmp/superset-overlay-root /usr/local/bin/ && ${adds}; grep -c 'OVERLAY_ROOT_COMMAND\\|CLAIM_FILES_COMMAND\\|OVERLAY_SHARED_DIR' /etc/superset/contract.sh`);
}

async function boot(box, overlay) {
	const m = {}; const s = Date.now(); const mark = (k) => (m[k] = Date.now() - s);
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

const wsMounts = () => ({ "/opt/agents": { drive: AGENTS, mode: "snapshot" }, "/mnt/superset-drive": { drive: "ovl-slice-d7", mode: "read-write" } });


const W = "ovl-slice-w7", G = "ovl-slice-g7";
// Fingerprint of what the boot may write on the lower, read from outside the namespace.
const LOWER = "{ readlink -f /opt/superset/bundle/current; cat /opt/superset/bundle/current.bundle-hash; ls -la --time-style=full-iso /usr/local/bin /etc/superset/rootfs 2>/dev/null; find /usr/local/share/superset -maxdepth 2 -printf '%p %T@\\n' 2>/dev/null | sort; } | sha256sum | cut -c1-16";
const stampsSince = (log, marker) => { const i = log.lastIndexOf(marker); return log.slice(i).split("\n").map((l) => l.split(" ")[1]).filter(Boolean); };
// The boot's order, what lands in the upper, and the files earlier cycles wrote.
async function report(box, b, cycle) {
	await new Promise((r) => setTimeout(r, 8000));
	const log = (await sh(box, "cat /var/log/superset/boot.log")).out;
	const thisBoot = stampsSince(log, " boot.start");
	const at = (p) => thisBoot.indexOf(p);
	const upper = await sh(box, "cd /var/lib/superset-overlay/upper/upper && ls -d opt usr/local/share usr/local/bin 2>/dev/null; find . -xdev -type f -newer /proc/1 2>/dev/null | grep -v '^./home\\|^./workspace\\|^./tmp\\|^./var/log\\|^./var/lib/superset/' | head -8");
	const files = await inside(box, `set -e; mkdir -p ~/ovl-keep; n=$(ls ~/ovl-keep | wc -l); echo ${cycle} > ~/ovl-keep/${cycle}; sync; echo "kept=$n root=$(findmnt -no FSTYPE /)"`);
	return {
		root: b.root,
		first_terminal_ms: b.m.first_terminal,
		stamps: thisBoot.filter((p) => /^(overlay|host\.(exec|ready)|assets\.(start|end|failed)|steps\.(start|end)|rootfs\.start|bundle\.)/.test(p)),
		assets_after_host_exec: at("assets.start") > at("host.exec") && at("host.exec") >= 0,
		assets_runs: thisBoot.filter((p) => p === "assets.start").length,
		claim: thisBoot.includes("overlay.claim") ? "ok" : thisBoot.includes("overlay.claim.failed") ? "failed" : "none",
		upper_platform: upper.out.trim(),
		files: files.out.trim().split("\n").at(-1),
	};
}
switch (process.argv[2]) {
	case "golden": {
		const box = await Sandbox.create({ ...creds, name: G, image: process.env.IMAGE, region: "sfo1", persistent: true, snapshotExpiration: 2 * 86400_000, keepLastSnapshots: { count: 1 }, timeout: 20 * 60_000, resources: { vcpus: 4 }, ports: [4879], mounts: { "/opt/agents": { drive: AGENTS, mode: "snapshot" } }, tags: { spike: "ovl-slice" } });
		const inst = await install(box);
		const clone = await sh(box, `install -d -o ubuntu -g ubuntu /workspace && runuser -u ubuntu -- git clone -q --depth 1 --branch ${REPO.baseBranch} ${REPO.url} /workspace/${REPO.path} && echo cloned; cat /opt/superset/bundle/current.bundle-hash`);
		const prev = box.currentSnapshotId; await box.stop();
		st.golden7 = (await waitStopped(G, prev)).currentSnapshotId; save();
		out({ install: inst.code, clone: clone.out.trim() });
		break;
	}
	case "create": {
		await Drive.getOrCreate({ ...creds, name: "ovl-slice-d7", region: "sfo1" });
		const box = await Sandbox.create({ ...creds, name: W, source: { type: "snapshot", snapshotId: st.golden7 }, region: "sfo1", persistent: false, timeout: 30 * 60_000, resources: { vcpus: 4 }, ports: [4879], mounts: wsMounts(), tags: { spike: "ovl-slice" } });
		out({ persistent: box.persistent, ...(await report(box, await boot(box, true), 0)) });
		break;
	}
	case "wake": {
		const n = Number(process.argv[3] ?? 3);
		for (let cycle = 1; cycle <= n; cycle++) {
			let box = await Sandbox.get({ ...creds, name: W, resume: false });
			let s = Date.now();
			await box.stop();
			await waitStopped(W);
			const stop_ms = Date.now() - s;
			box = await Sandbox.get({ ...creds, name: W, resume: false });
			out({ cycle, stop_ms, ...(await report(box, await boot(box, true), cycle)) });
		}
		break;
	}
	case "reboot-live": {
		const box = await Sandbox.get({ ...creds, name: W, resume: false });
		await inside(box, "setsid nohup sleep 3600 >/dev/null 2>&1 < /dev/null & echo $! > ~/bg.pid");
		const before = (await sh(box, LOWER)).out.trim();
		const kill = await sh(box, "kill $(cat /run/superset/host-service.pid) && sleep 1 && superset-overlay-root status");
		const b = await boot(box, true);
		await new Promise((r) => setTimeout(r, 8000));
		const log = (await sh(box, "cat /var/log/superset/boot.log")).out;
		const thisBoot = stampsSince(log, " boot.start");
		const after = (await sh(box, LOWER)).out.trim();
		const bg = await inside(box, "kill -0 $(cat ~/bg.pid) && echo bg-alive");
		out({ namespace_before_reboot: kill.out.trim(), first_terminal_ms: b.m.first_terminal, root: b.root, this_boot: thisBoot, lower_unchanged: before === after, terminal_process: bg.out.trim() });
		break;
	}
	case "cleanup": {
		for (const name of [W, G]) { try { await (await Sandbox.get({ ...creds, name, resume: false })).delete({ deleteOrphanSnapshots: true }); out({ deleted: name }); } catch (e) { out({ skip: name, why: String(e).slice(0, 80) }); } }
		for (let i = 0; i < 30; i++) { try { await (await Drive.get({ ...creds, name: "ovl-slice-d7" })).delete(); out({ deleted: "ovl-slice-d7" }); break; } catch (e) { if (/not.?found|404/i.test(String(e))) break; await new Promise((r) => setTimeout(r, 5000)); } }
		break;
	}
}
