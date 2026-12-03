// PR 5 real-box acceptance (spike only, never in the PR): PR 5's own provisionSandbox,
// stopAndSnapshot and wakeSandbox against real Vercel, from a test golden made from the
// released image. Every resource is ovl-slice-*. One JSON line per step; state in $OUT/state.json.
// bun --preload <pr5>/packages/trpc/test/setup-env.ts accept.ts golden|create|cycles <n>|cleanup
// Needs VERCEL_SANDBOX_TOKEN/TEAM_ID/PROJECT_ID, PR5 (worktree), IMAGE (release tag), BUNDLE (its sha).
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const PR5 = process.env.PR5 as string;
const { Sandbox, Snapshot } = await import(`${PR5}/node_modules/@vercel/sandbox`);
const { Drive } = await import(`${PR5}/node_modules/@vercel/sandbox`);
const vercel = await import(`${PR5}/packages/trpc/src/lib/sandbox/vercel.ts`);

const creds = {
	token: process.env.VERCEL_SANDBOX_TOKEN,
	teamId: process.env.VERCEL_SANDBOX_TEAM_ID,
	projectId: process.env.VERCEL_SANDBOX_PROJECT_ID,
};
const OUT = process.env.OUT ?? ".";
const STATE = `${OUT}/state.json`;
const st = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
const save = () => writeFileSync(STATE, JSON.stringify(st, null, 1));
const out = (o: object) =>
	console.log(JSON.stringify({ step: process.argv[2], at: new Date().toISOString(), ...o }));

const GOLDEN = "ovl-slice-g5";
const BOX = "ovl-slice-w5";
const DRIVE = "ovl-slice-d5";
const BUNDLE = process.env.BUNDLE as string;
const WS = "6f1c0d2e-0b1a-4c3d-9e8f-0000000005ce";
const REPO = { url: "https://github.com/octocat/Hello-World.git", branch: "ovl-slice", baseBranch: "master", path: "hello" };
const SECRET = "ovl-slice-secret-pr5";

const claim = {
	identity: {
		SUPERSET_SANDBOX_CONTRACT: "1",
		SUPERSET_BUNDLE_SHA: BUNDLE,
		SUPERSET_API_URL: "https://api.example.invalid",
		SUPERSET_SANDBOX_WORKSPACE_ID: WS,
		SUPERSET_SANDBOX_ORGANIZATION_ID: "a1b2c3d4-0000-4000-8000-000000000000",
		SUPERSET_SANDBOX_REPOSITORIES: JSON.stringify([REPO]),
		SUPERSET_SANDBOX_PLUGINS: "[]",
		SUPERSET_SANDBOX_IMAGE_TAG: "ovl-slice",
		SUPERSET_SANDBOX_PROVIDER: "vercel",
		SUPERSET_SANDBOX_OVERLAY: "1",
	},
	hostSecret: SECRET,
	managedEnv: {},
	networkPolicy: "allow-all",
	files: [
		{ path: "/etc/superset/environment.toml", content: "" },
		{ path: "/home/ubuntu/.ovl-slice-claim", content: "claim-v1\n" },
	],
	vcpus: 4,
};

const sh = async (box: any, script: string) => {
	const c = await box.runCommand({ cmd: "bash", args: ["-c", script], sudo: true });
	return { code: c.exitCode, out: ((await c.stdout()) + (await c.stderr())).trim() };
};
const inside = (box: any, script: string) =>
	sh(box, `echo ${Buffer.from(script).toString("base64")} | base64 -d | superset-overlay-root run runuser -u ubuntu -- bash -l`);
const get = () => Sandbox.get({ ...creds, name: BOX, resume: false });

async function firstTerminal(url: string, from: number): Promise<number> {
	const auth = { authorization: `Bearer ${SECRET}`, "content-type": "application/json" };
	const tid = crypto.randomUUID();
	for (;;) {
		const r = await fetch(`${url}/trpc/terminal.createSession`, { method: "POST", headers: auth, body: JSON.stringify({ json: { workspaceId: WS, terminalId: tid, initialCommand: "echo TERM-$(findmnt -no FSTYPE /)" } }) });
		if (r.ok) break;
		if (Date.now() - from > 120_000) throw new Error(`terminal never opened ${r.status}`);
		await Bun.sleep(200);
	}
	for (;;) {
		const q = encodeURIComponent(JSON.stringify({ json: { workspaceId: WS, terminalId: tid } }));
		const t = (await (await fetch(`${url}/trpc/terminal.snapshot?input=${q}`, { headers: auth })).text()).replace(/echo TERM-\$\(findmnt[^)]*\)/g, "");
		const m = /TERM-(overlay|xfs|ext4)/.exec(t);
		if (m) {
			if (m[1] !== "overlay") throw new Error(`terminal root is ${m[1]}`);
			return Date.now() - from;
		}
		if (Date.now() - from > 120_000) throw new Error("terminal printed nothing");
		await Bun.sleep(100);
	}
}

// Everything earlier cycles wrote must still be there; then this cycle adds its own.
async function checkAndWrite(box: any, cycle: number) {
	const r = await inside(box, `set -e
cd /workspace/hello
n=$(git rev-list --count HEAD ^origin/master 2>/dev/null || echo 0)
have=$(ls ~/ovl-keep 2>/dev/null | wc -l)
tmp=$(ls /tmp/ovl-junk-* 2>/dev/null | wc -l)
claim=$(cat ~/.ovl-slice-claim)
git fsck --no-progress >/dev/null && fsck=clean || fsck=bad
mkdir -p ~/ovl-keep && echo ${cycle} > ~/ovl-keep/${cycle}
echo "line ${cycle}" >> README && git -c user.email=s@x -c user.name=s commit -qam "ovl-slice ${cycle}"
echo junk > /tmp/ovl-junk-${cycle}
sync
echo "root=$(findmnt -no FSTYPE /) commits=$n files=$have tmp=$tmp fsck=$fsck claim=$claim df=$(df -h / | awk 'NR==2{print $2}')"`);
	return r.out.split("\n").at(-1);
}

switch (process.argv[2]) {
	case "golden": {
		const box = await Sandbox.create({ ...creds, name: GOLDEN, image: process.env.IMAGE, region: "sfo1", persistent: true, snapshotExpiration: 3 * 86400_000, keepLastSnapshots: { count: 1 }, timeout: 20 * 60_000, resources: { vcpus: 4 }, tags: { spike: "ovl-slice" } });
		const scripts = await sh(box, "ls /usr/local/bin/superset-overlay-root /usr/local/bin/superset-claim-files && cat /opt/superset/bundle/current.bundle-hash 2>/dev/null; readlink -f /opt/superset/bundle/current");
		const clone = await sh(box, `install -d -o ubuntu -g ubuntu /workspace && runuser -u ubuntu -- git clone -q --depth 1 --branch ${REPO.baseBranch} ${REPO.url} /workspace/${REPO.path} && echo cloned`);
		const prev = box.currentSnapshotId;
		await box.stop();
		st.golden = await vercel.waitForStopSnapshot(GOLDEN, prev);
		save();
		out({ scripts: scripts.out, clone: clone.out, golden: st.golden });
		break;
	}
	case "create": {
		if (!st.golden) throw new Error("run golden first");
		const s = Date.now();
		const made = await vercel.provisionSandbox({
			name: BOX,
			environment: { sourceKind: "snapshot", sourceRef: st.golden, region: "sfo1" },
			claim,
			workspaceDrive: DRIVE,
		});
		const provisioned = Date.now() - s;
		const box = await get();
		const term = await firstTerminal(made.hostTarget, s);
		out({ persistent: box.persistent, provisioned_ms: provisioned, create_to_first_terminal_ms: term, check: await checkAndWrite(box, 0) });
		break;
	}
	case "cycles": {
		const n = Number(process.argv[3] ?? 10);
		const rows = [];
		for (let cycle = 1; cycle <= n; cycle++) {
			let s = Date.now();
			await vercel.stopAndSnapshot(BOX);
			const stop_ms = Date.now() - s;
			s = Date.now();
			const woken = await vercel.wakeSandbox({ providerSandboxId: BOX, claim, workspaceDrive: DRIVE });
			const wake_ms = Date.now() - s;
			const term = await firstTerminal(woken.hostTarget, s);
			const box = await get();
			const row = { cycle, stop_ms, wake_ms, wake_to_first_terminal_ms: term, booted: woken.booted, snapshot: box.currentSnapshotId === st.golden ? "golden" : box.currentSnapshotId, check: await checkAndWrite(box, cycle) };
			rows.push(row);
			out(row);
		}
		const t = rows.map((r) => r.wake_to_first_terminal_ms).sort((a, b) => a - b);
		out({ summary: { cycles: n, wake_to_first_terminal_ms: { min: t[0], median: t[Math.floor(t.length / 2)], max: t.at(-1) } } });
		break;
	}
	case "cleanup": {
		for (const name of [BOX, GOLDEN]) {
			try {
				const b = await Sandbox.get({ ...creds, name, resume: false });
				await b.delete({ deleteOrphanSnapshots: true });
				out({ deleted: name });
			} catch (e) {
				out({ skip: name, why: String(e).slice(0, 80) });
			}
		}
		if (st.golden) {
			try {
				await (await Snapshot.get({ ...creds, snapshotId: st.golden })).delete();
				out({ deleted: st.golden });
			} catch (e) {
				out({ skip: "golden snapshot", why: String(e).slice(0, 80) });
			}
		}
		for (let i = 0; i < 30; i++) {
			try {
				await (await Drive.get({ ...creds, name: DRIVE })).delete();
				out({ deleted: DRIVE });
				break;
			} catch (e) {
				if (/not.?found|404/i.test(String(e))) break;
				await Bun.sleep(5000);
			}
		}
		break;
	}
}
