/**
 * Spike, not for main: rebuilds a cloud workspace box whose snapshot grew
 * big, so it wakes fast again. Run by hand, one box at a time.
 *
 * Vercel side (needs VERCEL_SANDBOX_TOKEN, VERCEL_SANDBOX_TEAM_ID, VERCEL_SANDBOX_PROJECT_ID):
 *   copy --box <name> [--dry-run] [--min-asleep-minutes 30] [--new-name <name>]
 *   preswap --old <name> --new <name> --forked-at <iso>   old untouched since the fork, new idle 2 h
 *   finalize --old <name> --new <name> --checked-at <iso> after a swap: race check, then retag both boxes
 *   retag --box <name> --kind workspace|rebuild-backup
 *   cleanup [--older-than-days 7] [--dry-run]    delete backups past their keep time
 *   make-test-box                                a rebuild-* test box with the test fixtures
 *   discard --box <new name>                     a rebuild-new box that will not be swapped in
 *   delete --box rebuild-*                       test resources only
 * Database side (needs DATABASE_URL, a role that can write cloud_workspaces):
 *   candidates --sizes <inventory.json> [--min-gb 20] [--org <id>]
 *   swap --workspace <id> --old <name> --new <name> --new-url <url> --forked-at <iso> [--dry-run]
 *   rollback --workspace <id> --old <name> --new <name> --old-url <url>
 */
import { mkdirSync, appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { SANDBOX_IMAGE_NAME } from "@superset/shared/constants";
import { SANDBOX_PORTS } from "@superset/shared/sandbox/contract";
import { Drive, Sandbox, Snapshot } from "@vercel/sandbox";

const argv = process.argv.slice(2);
const cmd = argv[0];
const arg = (flag: string, fallback?: string) => {
	const i = argv.indexOf(flag);
	return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const has = (flag: string) => argv.includes(flag);
const OUT = process.env.REBUILD_OUT ?? "rebuild-out";
mkdirSync(OUT, { recursive: true });
const creds = {
	token: process.env.VERCEL_SANDBOX_TOKEN ?? "",
	teamId: process.env.VERCEL_SANDBOX_TEAM_ID ?? "",
	projectId: process.env.VERCEL_SANDBOX_PROJECT_ID ?? "",
};
const started = Date.now();
let logFile = join(OUT, "rebuild.log");
const log = (line: string) => {
	const stamped = `${new Date().toISOString()} ${line}`;
	appendFileSync(logFile, `${stamped}\n`);
};
/** REBUILD_QUIET=1 keeps box names, workspace ids and URLs out of stdout (CI logs are public); the log file keeps them. */
const QUIET = process.env.REBUILD_QUIET === "1";
const redact = (line: string) =>
	line
		.replace(/\bws-[0-9a-f]{8,}\b/g, "ws-<redacted>")
		.replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/g, "<id>")
		.replace(/\b[0-9a-f]{16,}\b/g, "<hex>")
		.replace(/https:\/\/sb-[a-z0-9]+\.vercel\.run/g, "<url>")
		.replace(/\bsbx_[A-Za-z0-9]+\b/g, "sbx_<redacted>");
const say = (line: string) => {
	log(line);
	console.log(`${((Date.now() - started) / 1000).toFixed(0).padStart(5)}s ${QUIET ? redact(line) : line}`);
};

/** --box <name>, or --box-sha256 <hex> so a customer's box name never appears in a public run's inputs. */
async function boxArg(): Promise<string> {
	const name = arg("--box");
	if (name) return name;
	const want = arg("--box-sha256");
	if (!want) throw new Error("--box or --box-sha256 is required");
	const { createHash } = await import("node:crypto");
	for await (const b of await Sandbox.list({ ...creds, limit: 50 } as never)) {
		const n = (b as unknown as { name: string }).name;
		if (createHash("sha256").update(n).digest("hex") === want) return n;
	}
	throw new Error("no sandbox has that name hash");
}
const MANIFEST_PY = readFileSync(join(import.meta.dir, "box-manifest.py"));
const HOST_PORT = SANDBOX_PORTS.hostService;
const BACKUP_KIND = "rebuild-backup";
/** Not "workspace" until the swap, so the meter's adoption (2 h look-back) never bills our own sessions on it. */
const NEW_KIND = "rebuild-new";
const ADOPT_LOOKBACK_MS = 2 * 60 * 60 * 1000;
/** Live mounts on every box; their contents are never on the root disk. /run is on the root disk. */
const MOUNT_POINTS = ["/proc", "/sys", "/dev"];
/** Written by Vercel into every session and not writable by us; the copy keeps the new session's. */
const PLATFORM_FILES = ["/usr/local/share/ca-certificates/vercel-proxy-ca.crt", "/etc/pki/ca-trust/source/anchors/vercel-proxy-ca.pem"];
const KEEP_DAYS = 7;
/** --private: a customer box. Command output (paths, git status, tar warnings) is reduced to its size and sha256 everywhere. */
const PRIVATE = has("--private");
const digestOf = (out: string) => `<output withheld: ${out.length} chars, sha256 ${new Bun.CryptoHasher("sha256").update(out).digest("hex").slice(0, 16)}>`;

async function sh(box: Sandbox, script: string, label: string): Promise<{ code: number; out: string }> {
	const t = Date.now();
	const run = await box.runCommand({ cmd: "bash", args: ["-c", `set -o pipefail; ${script}`], sudo: true, detached: true });
	const done = await run.wait();
	const out = `${await done.stdout()}${await done.stderr()}`.replace(/sudo: unable to resolve host \S+: Name or service not known\n?/g, "");
	log(`[${label}] exit ${done.exitCode} in ${Date.now() - t} ms\n${PRIVATE ? digestOf(out) : out.slice(-20000)}`);
	return { code: done.exitCode, out: out.trim() };
}

async function must(box: Sandbox, script: string, label: string): Promise<string> {
	const r = await sh(box, script, label);
	if (r.code !== 0) throw new Error(`${label} failed (exit ${r.code}): ${PRIVATE ? digestOf(r.out) : r.out.slice(-400)}`);
	return r.out;
}

/** A release re-pushes the image; until it is prepared, calls answer 409 "No image ..." for a while. */
async function imageRetry<T>(label: string, run: () => Promise<T>): Promise<T> {
	const deadline = Date.now() + 20 * 60_000;
	for (;;) {
		try {
			return await run();
		} catch (error) {
			const text = String(error);
			if (!/409|No image|image_not_ready/.test(text) || Date.now() > deadline) throw error;
			say(`${label}: image not ready (${text.slice(0, 120)}); retrying in 15 s`);
			await new Promise((r) => setTimeout(r, 15_000));
		}
	}
}

async function getBox(name: string): Promise<Sandbox> {
	return Sandbox.get({ ...creds, name, resume: false } as never);
}

async function stopAndSize(name: string): Promise<{ ms: number; bytes: number }> {
	const t = Date.now();
	const box = await getBox(name);
	const res = (await imageRetry(`stop ${name}`, () => box.stop())) as { snapshot?: { sizeBytes: number } };
	let bytes = res.snapshot?.sizeBytes;
	if (bytes === undefined) {
		const snaps = await (await Snapshot.list({ ...creds, name, limit: 5 } as never)).toArray();
		bytes = snaps.sort((a, b) => b.createdAt - a.createdAt)[0]?.sizeBytes ?? -1;
	}
	return { ms: Date.now() - t, bytes };
}

async function resumeTimed(name: string): Promise<{ box: Sandbox; ms: number }> {
	const t = Date.now();
	const box = await imageRetry(`resume ${name}`, async () => {
		const b = await Sandbox.get({ ...creds, name, resume: true } as never);
		await b.runCommand({ cmd: "true" });
		return b;
	});
	return { box, ms: Date.now() - t };
}

async function sessions(name: string): Promise<{ id: string; requestedAt: number }[]> {
	const box = await getBox(name);
	const out: { id: string; requestedAt: number }[] = [];
	for await (const s of await box.listSessions({ sortOrder: "desc", limit: 20 } as never)) {
		out.push({ id: (s as { id: string }).id, requestedAt: (s as { requestedAt: number }).requestedAt });
		if (out.length >= 20) break;
	}
	return out;
}

async function agentsDrive(region: string): Promise<string> {
	const drives = (await (await Drive.list({ ...creds, sortBy: "name", namePrefix: `agent-tools-${region}-`, limit: 50 } as never)).toArray()) as unknown as { name: string; createdAt: Date; currentSandboxName?: string }[];
	const newest = drives.filter((d) => !d.currentSandboxName).sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))[0];
	if (!newest) throw new Error(`no agents drive in ${region}`);
	return newest.name;
}

const gb = (b: number) => `${(b / 1e9).toFixed(2)} GB`;

/** Copy: never touches the old box; reads its snapshot through a fork. */
async function copy() {
	const oldName = await boxArg();
	logFile = join(OUT, `${QUIET ? "box" : oldName}.log`);
	const minAsleep = Number(arg("--min-asleep-minutes", "30"));
	const dry = has("--dry-run");
	const inflight = (await (await Sandbox.list({ ...creds, sortBy: "name", namePrefix: "rebuild-src-", limit: 5 } as never)).toArray()).length;
	if (inflight) throw new Error(`another rebuild is in flight (${inflight} rebuild-src-* box); one box at a time`);

	const old = await getBox(oldName);
	const meta = old as unknown as {
		status: string; region: string; vcpus: number; tags?: Record<string, string>; timeout: number;
		statusUpdatedAt?: Date; currentSnapshotId?: string; mounts?: Record<string, { drive: string; mode: string }>;
		routes: { port: number }[]; networkPolicy?: unknown; snapshotExpiration?: number; keepLastSnapshots?: unknown; image?: string;
	};
		const pinned = meta.image?.split("@")[1];
	if (!pinned) throw new Error("old box has no pinned image digest");
	const image = `${SANDBOX_IMAGE_NAME}@${pinned}`;
	const asleepMin = meta.statusUpdatedAt ? (Date.now() - +new Date(meta.statusUpdatedAt)) / 60000 : 0;
	const snap = meta.currentSnapshotId ? await Snapshot.get({ ...creds, snapshotId: meta.currentSnapshotId } as never) : null;
	const before = { status: meta.status, region: meta.region, vcpus: meta.vcpus, asleepMinutes: Math.round(asleepMin), snapshotBytes: snap?.sizeBytes ?? -1, lastSession: (await sessions(oldName))[0] };
	say(`old ${oldName}: ${JSON.stringify({ ...before, snapshot: gb(before.snapshotBytes) })}`);
	if (meta.status !== "stopped") throw new Error(`old box is ${meta.status}, not stopped`);
	if (asleepMin < minAsleep) throw new Error(`old box asleep ${asleepMin.toFixed(0)} min < ${minAsleep}`);
	const workspaceId = meta.tags?.workspace ?? "test";
	const newName = arg("--new-name") ?? `ws-${workspaceId.replaceAll("-", "").slice(0, 16)}${randomBytes(4).toString("hex")}`;
	const xferName = `rebuild-xfer-${Date.now().toString(36)}`;
	const srcName = `rebuild-src-${Date.now().toString(36)}`;
	const agents = await agentsDrive(meta.region);
	say(`plan: fork ${oldName} -> ${srcName}, tar its root to drive ${xferName}, create ${newName} from ${image} in ${meta.region} (${meta.vcpus} vCPU, agents ${agents}), extract, verify, boot-check`);
	if (!(await taggedDigests()).has(pinned)) throw new Error(`old box digest ${pinned} is not named by any registry tag; the new box could not resume`);
	say(`old box digest is named by a registry tag`);
	if (dry) return;

	const forkedAt = new Date().toISOString();
	const summary: Record<string, unknown> = { old: oldName, new: newName, workspaceId, forkedAt, before };
	const cleanupNames: string[] = [];
	let drive: Drive | null = null;
	let ok = false;
	try {
		drive = await Drive.getOrCreate({ ...creds, name: xferName, region: meta.region } as never);
		let t = Date.now();
		const src = await Sandbox.fork({ ...creds, sourceSandbox: oldName, name: srcName, timeout: 120 * 60_000, resources: { vcpus: Math.max(4, meta.vcpus) }, tags: { kind: "rebuild-src" }, mounts: { "/mnt/xfer": { drive: xferName, mode: "read-write" } } } as never);
		cleanupNames.push(srcName);
		await src.runCommand({ cmd: "true" });
		summary.wakeBeforeMs = Date.now() - t;
		say(`fork up in ${summary.wakeBeforeMs} ms (this is a resume of the old snapshot)`);
		const oldAfterFork = await getBox(oldName);
		if (oldAfterFork.status !== "stopped" || (await sessions(oldName))[0]?.id !== before.lastSession?.id) throw new Error("the fork touched the old box; stopping");
		await src.writeFiles([{ path: "/mnt/xfer/box-manifest.py", content: MANIFEST_PY }]);
		await must(src, "findmnt -rn -o TARGET,FSTYPE,SOURCE | head -40; df -B1 --output=used,size / | tail -1", "src mounts");
		t = Date.now();
		summary.srcManifest = JSON.parse((await must(src, "cd /mnt/xfer && python3 box-manifest.py /mnt/xfer/src", "src manifest")).split("\n").pop() ?? "{}");
		say(`src manifest in ${Date.now() - t} ms: ${JSON.stringify(summary.srcManifest)}`);
		t = Date.now();
		await must(src, "cd / && tar --create --file=/mnt/xfer/root.tar --one-file-system --sparse --xattrs --xattrs-include='*' --acls --numeric-owner --exclude=./mnt/xfer --exclude=./opt/agents . ; c=$?; [ $c -le 1 ] && ls -l /mnt/xfer/root.tar && sync", "src tar");
		summary.tarMs = Date.now() - t;
		say(`tar written in ${summary.tarMs} ms`);
		await stopAndSize(srcName);

		t = Date.now();
		const fresh = await imageRetry("create", () => Sandbox.create({
			...creds, name: newName, image, region: meta.region, resources: { vcpus: meta.vcpus },
			ports: meta.routes.map((r) => r.port), timeout: 120 * 60_000, persistent: true, tags: { ...meta.tags, kind: NEW_KIND },
			networkPolicy: meta.networkPolicy, snapshotExpiration: meta.snapshotExpiration, keepLastSnapshots: meta.keepLastSnapshots,
			mounts: { "/mnt/xfer": { drive: xferName, mode: "snapshot" }, "/opt/agents": { drive: agents, mode: "snapshot" } },
		} as never));
		cleanupNames.push(newName);
		say(`new box ${newName} up in ${Date.now() - t} ms`);
		t = Date.now();
		const conflicts = await must(fresh, `python3 - <<'PY'
import os, shutil
fixed = []
with open('/mnt/xfer/src.tsv') as f:
    for line in f:
        cols = line.rstrip('\\n').split('\\t')
        kind, path = cols[0], cols[-1]
        try:
            st = os.lstat(path)
        except FileNotFoundError:
            continue
        if st.st_dev != os.lstat('/').st_dev:
            continue
        here_dir = os.path.isdir(path) and not os.path.islink(path)
        if here_dir != (kind == 'd'):
            shutil.rmtree(path) if here_dir else os.unlink(path)
            fixed.append(path)
print(len(fixed))
for p in fixed[:100]: print(p)
PY`, "new type conflicts");
		say(`cleared ${conflicts.split("\n")[0]} paths whose type differs from the old root`);
		await must(fresh, `cd / && tar --extract --file=/mnt/xfer/root.tar --sparse --xattrs --xattrs-include='*' --acls --numeric-owner --same-permissions --same-owner ${[...MOUNT_POINTS, ...PLATFORM_FILES].map((p) => `--exclude=.${p}`).join(" ")} -C /`, "new extract");
		summary.extractMs = Date.now() - t;
		say(`extracted in ${summary.extractMs} ms`);
		await fresh.writeFiles([{ path: "/dev/shm/box-manifest.py", content: MANIFEST_PY }]);
		const removed = await must(fresh, `python3 - <<'PY'
import os, shutil
keep = set()
with open('/mnt/xfer/src.tsv') as f:
    for line in f:
        keep.add(line.rstrip('\\n').rsplit('\\t', 1)[-1])
root = os.lstat('/').st_dev
skip = {'/mnt/xfer', '/opt/agents', '/lost+found'}
gone = []
for d, dirs, files in os.walk('/', topdown=True):
    dirs[:] = [x for x in dirs if os.path.join(d, x) not in skip and os.lstat(os.path.join(d, x)).st_dev == root]
    for x in list(dirs):
        p = os.path.join(d, x)
        if p not in keep:
            gone.append(p); dirs.remove(x)
            shutil.rmtree(p) if not os.path.islink(p) else os.unlink(p)
    for x in files:
        p = os.path.join(d, x)
        if p not in keep and not os.path.isdir(p) and os.lstat(p).st_dev == root:
            gone.append(p); os.unlink(p)
print(len(gone))
for g in gone[:200]: print(g)
PY`, "new remove extras");
		say(`removed ${removed.split("\n")[0]} paths the image had and the old root did not`);
		t = Date.now();
		summary.newManifest = JSON.parse((await must(fresh, "cd /dev/shm && python3 box-manifest.py /dev/shm/new", "new manifest")).split("\n").pop() ?? "{}");
		say(`new manifest in ${Date.now() - t} ms: ${JSON.stringify(summary.newManifest)}`);
		const compare = await must(fresh, `python3 - <<'PY'
import json
def rows(p):
    with open(p) as f:
        return {l.rstrip('\\n').rsplit('\\t', 1)[-1]: l.rstrip('\\n') for l in f}
a, b = rows('/mnt/xfer/src.tsv'), rows('/dev/shm/new.tsv')
only_a = sorted(set(a) - set(b)); only_b = sorted(set(b) - set(a))
changed = sorted(p for p in set(a) & set(b) if a[p] != b[p] and p not in ${JSON.stringify(PLATFORM_FILES)})
ga = json.load(open('/mnt/xfer/src.git.json')); gb = json.load(open('/dev/shm/new.git.json'))
print(json.dumps({"missing": len(only_a), "extra": len(only_b), "changed": len(changed), "git_equal": ga == gb,
  "samples": {"missing": only_a[:20], "extra": only_b[:20], "changed": [[a[p], b[p]] for p in changed[:20]]}}))
PY`, "compare");
		const cmp = JSON.parse(compare.split("\n").pop() ?? "{}");
		summary.compare = { missing: cmp.missing, extra: cmp.extra, changed: cmp.changed, gitEqual: cmp.git_equal };
		if (!PRIVATE) log(`compare samples: ${JSON.stringify(cmp.samples, null, 1)}`);
		say(`compare: ${JSON.stringify(summary.compare)}`);
		const exact = cmp.missing === 0 && cmp.extra === 0 && cmp.changed === 0 && cmp.git_equal;
		const srcGit = await fresh.readFileToBuffer({ path: "/mnt/xfer/src.git.json" });
		if (!srcGit) throw new Error("src.git.json missing");

		await imageRetry("update mounts", () => fresh.update({ mounts: { "/opt/agents": { drive: agents, mode: "snapshot" } }, timeout: meta.timeout } as never));
		const first = await stopAndSize(newName);
		const resumed = await resumeTimed(newName);
		summary.wakeAfterMs = resumed.ms;
		say(`new box: snapshot ${gb(first.bytes)} after copy, resumed in ${resumed.ms} ms`);
		const secret = randomBytes(24).toString("hex");
		await resumed.box.runCommand({ cmd: "sudo", args: ["--preserve-env=HOST_SERVICE_SECRET", "/usr/local/bin/superset-boot"], env: { HOST_SERVICE_SECRET: secret }, detached: true });
		const ready = await sh(resumed.box, `for i in $(seq 1 240); do curl -fsS -o /dev/null --max-time 2 localhost:${HOST_PORT}/trpc/health.check && echo ready && exit 0; sleep 0.5; done; echo not-ready; tail -30 /var/log/superset/boot.log 2>/dev/null; exit 1`, "boot check");
		summary.hostServiceReady = ready.code === 0;
		await resumed.box.writeFiles([
			{ path: "/dev/shm/box-manifest.py", content: MANIFEST_PY },
			{ path: "/dev/shm/src.git.json", content: srcGit },
		]);
		const gitAfter = await sh(resumed.box, `cd /dev/shm && python3 box-manifest.py /dev/shm/post --git-only >/dev/null && python3 -c "import json; a=json.load(open('/dev/shm/src.git.json')); b=json.load(open('/dev/shm/post.git.json')); print('equal' if a==b else 'DIFFERENT'); [print(k, a.get(k)==b.get(k)) for k in sorted(set(a)|set(b))]"`, "git after boot");
		summary.gitEqualAfterBoot = gitAfter.out.startsWith("equal");
		say(`git state after boot: ${gitAfter.out.split("\n")[0]}`);
		const last = await stopAndSize(newName);
		summary.snapshotAfterBytes = last.bytes;
		summary.newUrl = `https://${(await getBox(newName)).domain(HOST_PORT).replace(/^https?:\/\//, "")}`;
		ok = exact && summary.hostServiceReady === true && summary.gitEqualAfterBoot === true;
		summary.verdict = ok ? "READY TO SWAP" : "DO NOT SWAP";
		say(`new box final snapshot ${gb(last.bytes)}; host-service ready ${summary.hostServiceReady}; verdict ${summary.verdict}`);
	} finally {
		for (const name of cleanupNames.filter((n) => n.startsWith("rebuild-src-") || (!ok && n === newName))) {
			await (await getBox(name).catch(() => null))?.delete().catch((e) => say(`could not delete ${name}: ${e}`));
			say(`deleted ${name}`);
		}
		if (drive) {
			for (let i = 0; i < 30; i++) {
				const d = await Drive.get({ ...creds, name: xferName } as never).catch(() => null);
				if (!d || !(d as unknown as { currentSandboxName?: string }).currentSandboxName) break;
				await new Promise((r) => setTimeout(r, 5000));
			}
			await drive.delete().then(() => say(`deleted drive ${xferName}`), (e) => say(`could not delete drive ${xferName}: ${e}`));
		}
		summary.totalMs = Date.now() - started;
		writeFileSync(join(OUT, `${QUIET ? "box" : oldName}.json`), JSON.stringify(summary, null, 1));
		say(`SUMMARY ${JSON.stringify(summary)}`);
	}
}

/** Before the swap: the old box untouched since the fork, the new box idle past the meter's look-back. */

/** Digests some tag in the registry names; Vercel resumes a box only from one of these. */
async function taggedDigests(): Promise<Set<string>> {
	const { loginToRegistry } = await import("../registry");
	const repo = `${await loginToRegistry()}/${SANDBOX_IMAGE_NAME}`;
	const host = repo.split("/")[0] ?? "";
	const auth = JSON.parse(readFileSync(`${process.env.HOME}/.docker/config.json`, "utf8")).auths?.[host]?.auth ?? "";
	const res = await fetch(`https://${host}/v2/${repo.slice(host.length + 1)}/tags/list?n=1000`, { headers: { authorization: `Basic ${auth}` } });
	if (!res.ok) throw new Error(`registry tags: ${res.status}`);
	const digests = new Set<string>();
	for (const tag of ((await res.json()) as { tags?: string[] }).tags ?? []) {
		const head = await fetch(`https://${host}/v2/${repo.slice(host.length + 1)}/manifests/${tag}`, { method: "HEAD", headers: { authorization: `Basic ${auth}`, accept: "application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.oci.image.manifest.v1+json" } });
		const d = head.headers.get("docker-content-digest");
		if (d) digests.add(d);
	}
	return digests;
}

async function preswap() {
	const oldName = arg("--old") ?? "";
	const newName = arg("--new") ?? "";
	const forkedAt = Date.parse(arg("--forked-at") ?? "");
	if (!oldName || !newName || Number.isNaN(forkedAt)) throw new Error("--old, --new and --forked-at are required");
	logFile = join(OUT, `${oldName}.log`);
	const old = await getBox(oldName);
	const fresh = await getBox(newName);
	const late = (await sessions(oldName)).filter((s) => s.requestedAt >= forkedAt);
	const idle = Date.now() - +new Date((fresh as unknown as { statusUpdatedAt: Date }).statusUpdatedAt);
	const pinned = (fresh as unknown as { image?: string }).image?.split("@")[1];
	const tagged = pinned ? (await taggedDigests()).has(pinned) : false;
	say(`new box image ${pinned ?? "(none)"} ${tagged ? "is named by a tag" : "is NOT named by any tag"}`);
	const problems = [
		!tagged && "new box image digest is not named by any registry tag, so it cannot resume",
		old.status !== "stopped" && `old box is ${old.status}`,
		late.length > 0 && `old box has ${late.length} session(s) since the fork`,
		fresh.status !== "stopped" && `new box is ${fresh.status}`,
		fresh.tags?.kind !== NEW_KIND && `new box kind is ${fresh.tags?.kind}`,
		idle < ADOPT_LOOKBACK_MS && `new box stopped only ${Math.round(idle / 60000)} min ago; wait ${Math.ceil((ADOPT_LOOKBACK_MS - idle) / 60000)} min`,
	].filter(Boolean);
	if (problems.length) {
		say(`PRESWAP NOT READY: ${problems.join("; ")}`);
		process.exitCode = 2;
		return;
	}
	say(`PRESWAP READY checked-at ${new Date().toISOString()} new-url https://${fresh.domain(HOST_PORT).replace(/^https?:\/\//, "")}`);
}

/** After the swap: no wake raced onto the old box, then the new box becomes the workspace's and the old the backup. */
async function finalize() {
	const oldName = arg("--old") ?? "";
	const newName = arg("--new") ?? "";
	const checkedAt = Date.parse(arg("--checked-at") ?? "");
	if (!oldName || !newName || Number.isNaN(checkedAt)) throw new Error("--old, --new and --checked-at are required");
	logFile = join(OUT, `${oldName}.log`);
	const box = await getBox(oldName);
	const late = (await sessions(oldName)).filter((s) => s.requestedAt >= checkedAt);
	if (box.status !== "stopped" || late.length) {
		say(`RACE: ${oldName} is ${box.status} with ${late.length} session(s) since ${new Date(checkedAt).toISOString()}; run rollback, do not retag`);
		process.exitCode = 2;
		return;
	}
	const fresh = await getBox(newName);
	await fresh.update({ tags: { ...(fresh.tags ?? {}), kind: "workspace" } } as never);
	const tags = { ...(box.tags ?? {}), kind: BACKUP_KIND, rebuiltAt: String(Date.now()) };
	await box.update({ tags } as never);
	say(`FINALIZED ${newName} is the workspace box; ${oldName} kept stopped as the rollback copy until ${new Date(Date.now() + KEEP_DAYS * 86400000).toISOString()}`);
}

async function retag() {
	const name = await boxArg();
	const kind = arg("--kind") ?? "";
	if (!["workspace", BACKUP_KIND, NEW_KIND].includes(kind)) throw new Error("--kind workspace|rebuild-backup|rebuild-new");
	const box = await getBox(name);
	const { rebuiltAt: _drop, ...rest } = box.tags ?? {};
	const tags = kind === BACKUP_KIND ? { ...rest, kind, rebuiltAt: String(Date.now()) } : { ...rest, kind };
	await box.update({ tags } as never);
	say(`${name} tags ${JSON.stringify(tags)}`);
}

async function cleanup() {
	const days = Number(arg("--older-than-days", String(KEEP_DAYS)));
	for await (const b of await Sandbox.list({ ...creds, tags: { kind: BACKUP_KIND } } as never)) {
		const box = b as unknown as { name: string; tags?: Record<string, string> };
		const age = (Date.now() - Number(box.tags?.rebuiltAt ?? Date.now())) / 86400000;
		if (age < days) { say(`keep ${box.name} (${age.toFixed(1)} d)`); continue; }
		if (has("--dry-run")) { say(`would delete ${box.name} (${age.toFixed(1)} d)`); continue; }
		await (await getBox(box.name)).delete();
		say(`deleted ${box.name} (${age.toFixed(1)} d)`);
	}
}

/** Behaviour, not just bytes: the test fixtures still work on a box. Test boxes only. */
async function checkTest() {
	const name = arg("--box") ?? "";
	if (!name.startsWith("rebuild-")) throw new Error("check-test only takes rebuild-* boxes");
	logFile = join(OUT, `${name}.log`);
	const { box, ms } = await resumeTimed(name);
	const out = await sh(box, `
echo "apt: $(dpkg-query -W -f='\${Status}' sl 2>&1)"
echo "db rows: $(sqlite3 /var/lib/rebuild-test/test.db 'select count(*) from t' 2>&1)"
(dockerd >/tmp/dockerd-check.log 2>&1 &); for i in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 1; done
echo "docker images: $(docker images --format '{{.Repository}}:{{.Tag}}' 2>&1 | sort | tr '\n' ' ')"
echo "docker run: $(docker run --rm rebuild-test:keep echo alive 2>&1 | tail -1)"
pkill dockerd
R=$(git -c safe.directory='*' -C /workspace rev-parse --show-toplevel 2>/dev/null || echo /workspace)
echo "stash: $(git -c safe.directory='*' -C "$R" stash list 2>&1 | head -2 | tr '\n' ' ')"
echo "dirty: $(git -c safe.directory='*' -C "$R" status --porcelain 2>&1 | head -5 | tr '\n' ' ')"
echo "sparse: apparent $(du --apparent-size -m /home/ubuntu/rebuild-sparse | cut -f1) MB, on disk $(du -m /home/ubuntu/rebuild-sparse | cut -f1) MB"
echo "xattr: $(getfattr -n user.rebuild --only-values /home/ubuntu/rebuild-hl-a 2>&1)"
echo "hardlink: $(stat -c '%h %i' /home/ubuntu/rebuild-hl-a) / $(stat -c '%h %i' /home/ubuntu/rebuild-hl-b)"
echo "symlink: $(readlink /home/ubuntu/rebuild-symlink)"
echo "setuid: $(stat -c '%A %U' /usr/local/bin/rebuild-setuid)"
echo "owner: $(stat -c '%u:%g' /var/lib/rebuild-test)"
echo "dotfile: $(cat /home/ubuntu/.rebuild-dotfile)"
`, "check-test");
	say(`CHECK ${name} (resumed in ${ms} ms):\n${out.out}`);
	await stopAndSize(name);
}

/** A new box that will not be swapped in (the user woke the old one, or verification failed later). */
async function discard() {
	const name = arg("--box") ?? "";
	const box = await getBox(name);
	if (box.tags?.kind !== NEW_KIND) throw new Error(`${name} is tagged ${box.tags?.kind}, not ${NEW_KIND}; refusing`);
	const snaps = await (await Snapshot.list({ ...creds, name, limit: 50 } as never)).toArray();
	await box.delete();
	for (const snap of snaps) await (await Snapshot.get({ ...creds, snapshotId: snap.id } as never)).delete().catch(() => {});
	say(`discarded ${name} and ${snaps.length} snapshot(s)`);
}

async function deleteTest() {
	const name = arg("--box") ?? "";
	if (!name.startsWith("rebuild-")) throw new Error("delete only takes rebuild-* test resources");
	const snaps = await (await Snapshot.list({ ...creds, name, limit: 50 } as never)).toArray();
	const box = await getBox(name).catch(() => null);
	if (box) await box.delete();
	for (const snap of snaps) await (await Snapshot.get({ ...creds, snapshotId: snap.id } as never)).delete().catch(() => {});
	const left = (await (await Snapshot.list({ ...creds, name, limit: 50 } as never)).toArray()).filter((x) => x.status !== "deleted").length;
	say(`snapshots of ${name}: ${snaps.length} deleted, ${left} left`);
	const d = await Drive.get({ ...creds, name } as never).catch(() => null);
	if (d) await d.delete();
	say(`deleted ${name}: box ${box ? "yes" : "none"}, drive ${d ? "yes" : "none"}`);
}

async function makeTestBox() {
	process.env.SKIP_ENV_VALIDATION ??= "1";
	const { provisionSandbox, wakeSandbox } = await import("@superset/trpc/lib/sandbox/vercel");
	const { SANDBOX_CONTRACT_VERSION } = await import("@superset/shared/sandbox/contract");
	const name = `rebuild-test-${Date.now().toString(36)}`;
	logFile = join(OUT, `${name}.log`);
	const bundleSha = arg("--bundle") ?? "";
	const ws = crypto.randomUUID();
	const claim = {
		identity: {
			SUPERSET_SANDBOX_CONTRACT: String(SANDBOX_CONTRACT_VERSION), SUPERSET_BUNDLE_SHA: bundleSha, SUPERSET_API_URL: "http://localhost:3001",
			SUPERSET_SANDBOX_WORKSPACE_ID: ws, SUPERSET_SANDBOX_ORGANIZATION_ID: crypto.randomUUID(),
			SUPERSET_SANDBOX_REPOSITORIES: JSON.stringify([{ url: "https://github.com/paradevai/paradev.git", branch: `superset/rebuild-test-${ws.slice(0, 8)}`, baseBranch: "main", path: "." }]),
			SUPERSET_SANDBOX_IMAGE_TAG: SANDBOX_IMAGE_NAME, SUPERSET_SANDBOX_PROVIDER: "vercel",
		},
		hostSecret: randomBytes(24).toString("hex"), managedEnv: {}, networkPolicy: "allow-all", vcpus: 4,
	};
	await provisionSandbox({ name, environment: { sourceKind: "image", sourceRef: SANDBOX_IMAGE_NAME, region: "iad1" }, claim } as never);
	await wakeSandbox({ providerSandboxId: name, claim } as never);
	const box = await getBox(name);
	say(`test box ${name} up (workspace ${ws}); adding fixtures`);
	await must(box, `
for i in $(seq 1 120); do grep -q 'steps.end\\|checkout.ready' /var/log/superset/boot.log 2>/dev/null && break; sleep 2; done
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq && apt-get install -y -qq sl sqlite3 attr docker.io >/dev/null 2>&1; echo "apt exit $?"
(dockerd >/var/log/dockerd-test.log 2>&1 &) ; for i in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 1; done
docker pull -q alpine:3.20 && docker tag alpine:3.20 rebuild-test:keep && echo "docker images: $(docker images -q | wc -l)" || echo "docker unavailable: $(tail -3 /var/log/dockerd-test.log)"
pkill dockerd; sleep 2
mkdir -p /var/lib/rebuild-test && sqlite3 /var/lib/rebuild-test/test.db "create table t(x); insert into t values (1),(2),(3);" && echo "db rows: $(sqlite3 /var/lib/rebuild-test/test.db 'select count(*) from t')"
cd /workspace && R=$(git -c safe.directory='*' rev-parse --show-toplevel 2>/dev/null || echo /workspace)
cd "$R" && sudo -u ubuntu bash -c 'git config user.email t@example.com; git config user.name t; echo stash-me >> README.md; git stash push -q -m rebuild-test-stash; echo dirty >> README.md; echo untracked > rebuild-untracked.txt; mkdir -p rebuild-dir && echo x > rebuild-dir/f'
cd /home/ubuntu && sudo -u ubuntu bash -c 'echo dot > .rebuild-dotfile; ln -sf .rebuild-dotfile rebuild-symlink; echo hl > rebuild-hl-a; ln -f rebuild-hl-a rebuild-hl-b; truncate -s 2G rebuild-sparse; setfattr -n user.rebuild -v yes rebuild-hl-a'
install -m 4755 /bin/true /usr/local/bin/rebuild-setuid; chown 1234:1234 /var/lib/rebuild-test
dd if=/dev/urandom of=/rebuild-bloat bs=4M count=7680 status=none; sync; rm -f /rebuild-bloat; sync
df -B1G --output=used / | tail -1`, "fixtures");
	await stopAndSize(name);
	await new Promise((r) => setTimeout(r, 1000));
	const size = (await (await Snapshot.list({ ...creds, name, limit: 3 } as never)).toArray()).sort((a, b) => b.createdAt - a.createdAt)[0]?.sizeBytes ?? -1;
	say(`TESTBOX ${name} stopped, snapshot ${gb(size)}`);
}


/** Reads only, plus one no-op update on rebuild-new boxes: the image each box is pinned to, and whether a call on it answers. */
async function probe() {
	const names = (arg("--boxes") ?? "").split(",").filter(Boolean);
	for (const name of names) {
		const box = await getBox(name);
		const b = box as unknown as { image?: string; status: string; tags?: Record<string, string>; createdAt?: number; currentSnapshotId?: string };
		say(`PROBE ${name} status ${b.status} kind ${b.tags?.kind} image ${b.image ?? "(none)"} snapshot ${b.currentSnapshotId ?? "-"}`);
		if (b.tags?.kind === NEW_KIND) {
			try {
				await box.update({ timeout: box.timeout } as never);
				say(`PROBE ${name} update ok`);
			} catch (error) {
				say(`PROBE ${name} update failed: ${String(error).slice(0, 200)}`);
			}
		}
	}
	let n = 0;
	const seen = new Map<string, number>();
	for await (const b of await Sandbox.list({ ...creds, tags: { kind: "workspace" }, limit: 50 } as never)) {
		const name = (b as unknown as { name: string }).name;
		const img = ((await getBox(name)) as unknown as { image?: string }).image ?? "(none)";
		seen.set(img, (seen.get(img) ?? 0) + 1);
		if (++n >= 40) break;
	}
	for (const [img, count] of seen) say(`FLEET image ${img}: ${count} of ${n} workspace boxes`);
}


/** Which tags the registry holds and whether each pinned digest still resolves. Reads only. */
async function registryProbe() {
	const { loginToRegistry } = await import("../registry");
	const repo = `${await loginToRegistry()}/${SANDBOX_IMAGE_NAME}`;
	const run = (args: string[]) => {
		const r = Bun.spawnSync(args, { stdout: "pipe", stderr: "pipe" });
		return { code: r.exitCode, out: `${r.stdout}${r.stderr}`.trim() };
	};
	const host = repo.split("/")[0] ?? "";
	const path = repo.slice(host.length + 1);
	const auth = JSON.parse(readFileSync(`${process.env.HOME}/.docker/config.json`, "utf8")).auths?.[host]?.auth ?? "";
	const tagsRes = await fetch(`https://${host}/v2/${path}/tags/list?n=1000`, { headers: { authorization: `Basic ${auth}` } });
	const tags = tagsRes.ok ? ((await tagsRes.json()) as { tags?: string[] }).tags ?? [] : [];
	say(`REGISTRY tags (${tagsRes.status}): ${tags.length}`);
	for (const tag of tags) {
		const r = run(["docker", "buildx", "imagetools", "inspect", `${repo}:${tag}`, "--format", "{{json .Manifest}}"]);
		const digest = r.out.match(/"digest":\s*"(sha256:[0-9a-f]+)"/)?.[1] ?? r.out.slice(0, 120);
		say(`REGISTRY tag ${tag} -> ${digest}`);
	}
	for (const d of (arg("--digests") ?? "").split(",").filter(Boolean)) {
		const r = run(["docker", "buildx", "imagetools", "inspect", `${repo}@sha256:${d}`]);
		say(`REGISTRY digest ${d.slice(0, 12)} exit ${r.code}: ${r.out.split("\n").slice(0, 6).join(" | ").slice(0, 400)}`);
	}
}

async function main() {
	if (["copy", "preswap", "finalize", "check-test", "discard", "retag", "cleanup", "delete", "make-test-box", "probe", "registry"].includes(cmd ?? "") && !creds.token) throw new Error("Vercel credentials missing");
	switch (cmd) {
		case "copy": return copy();
		case "preswap": return preswap();
		case "finalize": return finalize();
		case "retag": return retag();
		case "cleanup": return cleanup();
		case "delete": return deleteTest();
		case "check-test": return checkTest();
		case "discard": return discard();
		case "make-test-box": return makeTestBox();
		case "probe": return probe();
		case "registry": return registryProbe();
		case "candidates": case "swap": case "rollback":
			return (await import("./rebuild-db")).run(cmd, arg, has, say);
		default: throw new Error(`unknown command ${cmd}`);
	}
}

await main().catch((e) => { say(`ERROR ${String(e).slice(0, 600)}`); process.exitCode = 1; });
