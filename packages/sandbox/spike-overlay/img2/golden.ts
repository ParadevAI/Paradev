// golden.ts <name> <image> <region>: the extra step of design C. A persistent box from the image, stopped once, so its
// snapshot becomes the golden that workspaces start from. Prints the time of each step and the snapshot's size.
import { Sandbox } from "@vercel/sandbox";

const creds = { token: process.env.VERCEL_TOKEN ?? "", teamId: process.env.VERCEL_ORG_ID ?? "", projectId: process.env.OVL_PROJECT_ID ?? "" };
const [name, image, region] = process.argv.slice(2);
if (!name.startsWith("img2-")) throw new Error("names must start with img2-");
const t0 = Date.now();
const box: any = await Sandbox.create({ ...creds, name, image, region, persistent: true, snapshotExpiration: 0, timeout: 10 * 60_000, resources: { vcpus: 8 } } as any);
const created = Date.now() - t0;
await box.runCommand("true");
const t1 = Date.now();
const r: any = await box.stop();
const stopped = Date.now() - t1;
const snap = r?.snapshot ?? (await Sandbox.get({ ...creds, name, resume: false } as any) as any);
console.log(JSON.stringify({ name, region, create_ms: created, stop_snapshot_ms: stopped, total_ms: Date.now() - t0,
	snapshot: snap?.id ?? snap?.currentSnapshotId ?? null, snapshot_bytes: snap?.sizeBytes ?? null }));
