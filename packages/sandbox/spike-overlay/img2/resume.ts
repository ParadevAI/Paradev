// resume.ts <prefix> <image> [region]: can a box created from an image resume after stop?
// a: persistent:false as created. b: persistent:false, then update({ persistent: true }) before the stop.
import { Sandbox, Snapshot } from "@vercel/sandbox";

const creds = { token: process.env.VERCEL_TOKEN ?? "", teamId: process.env.VERCEL_ORG_ID ?? "", projectId: process.env.OVL_PROJECT_ID ?? "" };
const [prefix, image, region = "sfo1"] = process.argv.slice(2);
if (!prefix.startsWith("img2-")) throw new Error("names must start with img2-");
const since = (t: number) => Date.now() - t;

async function trial(kind: "a" | "b") {
	const name = `${prefix}-${kind}`;
	const row: Record<string, unknown> = { kind, name };
	const box: any = await Sandbox.create({ ...creds, name, image, region, persistent: false, timeout: 10 * 60_000, resources: { vcpus: 2 } } as any);
	if (kind === "b") { const t = Date.now(); await box.update({ persistent: true }); row.update_ms = since(t); }
	await box.runCommand("bash", ["-c", "echo kept > /var/tmp/marker"]);
	let t = Date.now();
	const stopped: any = await box.stop();
	row.stop_ms = since(t); row.stop_reason = box.currentSession?.()?.stopReason ?? null;
	row.snapshot_size = stopped?.snapshot?.sizeBytes ?? null;
	t = Date.now();
	try {
		const again: any = await Sandbox.get({ ...creds, name });
		const r = await again.runCommand("bash", ["-c", "cat /var/tmp/marker 2>/dev/null || echo missing"]);
		row.resume_ms = since(t); row.marker = (await r.stdout()).trim();
		await again.stop();
	} catch (e: any) { row.resume_ms = since(t); row.resume_error = String(e?.message ?? e).slice(0, 300); }
	const b: any = await Sandbox.get({ ...creds, name, resume: false } as any);
	const list: any = await b.listSnapshots();
	for (const x of list.snapshots ?? []) await (await (Snapshot as any).get({ ...creds, snapshotId: x.id })).delete().catch(() => {});
	await b.delete();
	return row;
}

for (const k of ["a", "b"] as const) console.log(JSON.stringify(await trial(k).catch((e) => ({ kind: k, error: String(e?.message ?? e).slice(0, 300) }))));
