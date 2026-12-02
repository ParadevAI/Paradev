// phases.ts <name-prefix> <n> <parallel> <source> [region]: n creates (parallel at a time), each deleted after.
// source: image:<ref> | snapshot:<id> | default (Vercel's managed universal image) | fork:<sandbox>
// Prints one JSON line per create: client send -> API requestedAt -> VM startedAt -> create returns -> first command.
import { Sandbox } from "@vercel/sandbox";

const creds = { token: process.env.VERCEL_TOKEN ?? "", teamId: process.env.VERCEL_ORG_ID ?? "", projectId: process.env.OVL_PROJECT_ID ?? "" };
const [prefix, nArg, parArg, source, region = "sfo1"] = process.argv.slice(2);
if (!prefix.startsWith("img2-")) throw new Error("names must start with img2-");
const n = Number(nArg), par = Number(parArg);

async function one(i: number) {
	const name = `${prefix}-${i}`;
	const base: any = { ...creds, name, timeout: 10 * 60_000, persistent: false, resources: { vcpus: 8 }, tags: { spike: "img2" } };
	const [kind, ref] = [source.split(":")[0], source.slice(source.indexOf(":") + 1)];
	const send = Date.now();
	let box: any;
	try {
		box = kind === "fork" ? await Sandbox.fork({ ...base, sourceSandbox: ref, persistent: true })
			: await Sandbox.create({ ...base, region, ...(kind === "image" ? { image: ref } : kind === "snapshot" ? { source: { type: "snapshot", snapshotId: ref } } : {}) });
	} catch (e: any) { return { i, error: String(e?.message ?? e).slice(0, 200) }; }
	const ret = Date.now();
	const r = await box.runCommand("bash", ["-c", "cat /proc/uptime; date +%s.%N"]);
	const out = (await r.stdout()).trim().split("\n");
	const cmd = Date.now();
	const s = box.currentSession?.() ?? box;
	const req = s.requestedAt?.getTime?.() ?? null, start = s.startedAt?.getTime?.() ?? null;
	const guestNow = Number(out[1]) * 1000, uptime = Number(out[0].split(" ")[0]) * 1000;
	await box.delete().catch(() => {});
	return {
		i, region: box.region,
		create_ms: ret - send, first_cmd_ms: cmd - ret, total_ms: cmd - send,
		api_accept_ms: req ? req - send : null, queue_to_vm_ms: req && start ? start - req : null, vm_to_return_ms: start ? ret - start : null,
		guest_boot_before_cmd_ms: Math.round(uptime), guest_boot_vs_vm_start_ms: start ? Math.round(guestNow - uptime - start) : null,
	};
}

const results: any[] = [];
for (let i = 1; i <= n; i += par) {
	const batch = await Promise.all(Array.from({ length: Math.min(par, n - i + 1) }, (_, k) => one(i + k)));
	for (const b of batch) { console.log(JSON.stringify({ source: source.replace(/@sha256:[0-9a-f]{58}/, "@…"), par, ...b })); results.push(b); }
}
