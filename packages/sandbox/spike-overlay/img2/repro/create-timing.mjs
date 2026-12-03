// create-timing.mjs <mode> <n> <source> [region]
//   mode: seq (n creates one after another) | par (n at once) | once
//   source: an image reference (vercel/sandbox/ubuntu, my-repo:tag, my-repo@sha256:...) or snapshot:<id>
// Needs @vercel/sandbox and VERCEL_TOKEN, VERCEL_TEAM_ID, VERCEL_PROJECT_ID. Prints one JSON line per create
// and deletes each sandbox after its first command.
import { Sandbox } from "@vercel/sandbox";

const [mode, nArg, source, region = "sfo1"] = process.argv.slice(2);
const creds = { token: process.env.VERCEL_TOKEN, teamId: process.env.VERCEL_TEAM_ID, projectId: process.env.VERCEL_PROJECT_ID };
const n = mode === "once" ? 1 : Number(nArg);
const run = `${Date.now().toString(36)}`;

async function one(i) {
	const name = `${process.env.NAME_PREFIX ?? "repro"}-${run}-${i}`;
	const from = source.startsWith("snapshot:") ? { source: { type: "snapshot", snapshotId: source.slice(9) } } : { image: source };
	const sent = new Date();
	let box;
	try {
		box = await Sandbox.create({ ...creds, name, region, persistent: false, timeout: 5 * 60_000, resources: { vcpus: 2 }, ...from });
	} catch (e) {
		return { i, sent: sent.toISOString(), source, error: String(e?.message ?? e).slice(0, 300) };
	}
	const returned = Date.now();
	const cmd = await box.runCommand("true");
	const firstCmd = Date.now();
	const s = box.currentSession();
	const row = {
		i, sent: sent.toISOString(), region: box.region, source, image: box.image ?? null, sandbox: box.name, session: s.sessionId,
		api_requested_ms: s.requestedAt.getTime() - sent.getTime(), vm_started_ms: s.startedAt ? s.startedAt.getTime() - sent.getTime() : null,
		create_returned_ms: returned - sent.getTime(), first_command_ms: firstCmd - sent.getTime(), exit: cmd.exitCode,
	};
	await box.delete().catch(() => {});
	return row;
}

const print = (r) => console.log(JSON.stringify({ mode, ...r }));
if (mode === "par") (await Promise.all(Array.from({ length: n }, (_, k) => one(k + 1)))).forEach(print);
else for (let i = 1; i <= n; i++) print(await one(i));
