/** Database half of rebuild-box.ts: candidates, the conditional swap and its rollback. Needs DATABASE_URL. */
import { readFileSync } from "node:fs";
import { SQL } from "bun";

type Arg = (flag: string, fallback?: string) => string | undefined;
const MIN_ASLEEP_MINUTES = 30;

export async function run(cmd: string, arg: Arg, has: (flag: string) => boolean, say: (line: string) => void) {
	const url = process.env.DATABASE_URL;
	if (!url) throw new Error("DATABASE_URL is required");
	const sql = new SQL(url);
	try {
		if (cmd === "candidates") return await candidates(sql, arg, say);
		if (cmd === "swap") return await swap(sql, arg, has, say);
		if (cmd === "rollback") return await rollback(sql, arg, say);
	} finally {
		await sql.close();
	}
}

async function candidates(sql: SQL, arg: Arg, say: (line: string) => void) {
	const sizes = JSON.parse(readFileSync(arg("--sizes") ?? "", "utf8")) as { name: string | null; sizeBytes: number }[];
	const minBytes = Number(arg("--min-gb", "20")) * 1e9;
	const org = arg("--org");
	const big = new Map(sizes.filter((r) => r.name && r.sizeBytes >= minBytes).map((r) => [r.name as string, r.sizeBytes]));
	const rows = await sql`
		select cw.id, cw.organization_id, cw.provider_sandbox_id, cw.status,
			(select max(b.stopped_at) from cloud_workspace_boots b where b.cloud_workspace_id = cw.id) last_stop,
			(select count(*) from cloud_workspace_boots b where b.cloud_workspace_id = cw.id and b.stopped_at is null) open_boots
		from cloud_workspaces cw
		where cw.provider_sandbox_id in ${sql([...big.keys()])} and cw.deleted_at is null`;
	for (const r of rows) {
		if (org && r.organization_id !== org) continue;
		const asleepMin = r.last_stop ? (Date.now() - new Date(r.last_stop).getTime()) / 60000 : null;
		const eligible = r.status === "asleep" && Number(r.open_boots) === 0 && asleepMin !== null && asleepMin >= MIN_ASLEEP_MINUTES;
		say(`CANDIDATE ${r.provider_sandbox_id}\t${(big.get(r.provider_sandbox_id)! / 1e9).toFixed(1)} GB\torg ${r.organization_id}\tworkspace ${r.id}\t${r.status}\tasleep ${asleepMin === null ? "?" : Math.round(asleepMin)} min\t${eligible ? "eligible" : "not now"}`);
	}
}

/** One conditional write; refuses unless the row still names the old box, is asleep, and no boot began since the fork. */
async function swap(sql: SQL, arg: Arg, has: (flag: string) => boolean, say: (line: string) => void) {
	const id = arg("--workspace") ?? "";
	const oldName = arg("--old") ?? "";
	const newName = arg("--new") ?? "";
	const newUrl = arg("--new-url") ?? "";
	const forkedAt = arg("--forked-at") ?? "";
	if (!id || !oldName || !newName || !newUrl || Number.isNaN(Date.parse(forkedAt))) throw new Error("--workspace, --old, --new, --new-url and --forked-at are required");
	await sql.begin(async (tx) => {
		const [row] = await tx`select id, provider_sandbox_id, status, sandbox_url, deleted_at from cloud_workspaces where id = ${id} for update`;
		const [boots] = await tx`
			select count(*) filter (where started_at >= ${forkedAt}) since_fork,
				count(*) filter (where stopped_at is null) open,
				max(stopped_at) last_stop
			from cloud_workspace_boots where cloud_workspace_id = ${id}`;
		const asleepMin = boots?.last_stop ? (Date.now() - new Date(boots.last_stop).getTime()) / 60000 : 0;
		const problems = [
			!row && "no such workspace",
			row && row.provider_sandbox_id !== oldName && `row names ${row.provider_sandbox_id}, not ${oldName}`,
			row && row.status !== "asleep" && `row is ${row.status}`,
			row?.deleted_at && "row is archived",
			Number(boots?.since_fork) > 0 && `${boots.since_fork} boot(s) since the fork`,
			Number(boots?.open) > 0 && `${boots.open} open boot(s)`,
			asleepMin < MIN_ASLEEP_MINUTES && `asleep only ${Math.round(asleepMin)} min`,
		].filter(Boolean);
		if (problems.length) {
			say(`SWAP REFUSED ${id}: ${problems.join("; ")}`);
			process.exitCode = 2;
			return;
		}
		say(`old url ${row.sandbox_url} (keep it for rollback)`);
		if (has("--dry-run")) {
			say(`SWAP DRY RUN ${id}: would point ${oldName} -> ${newName}`);
			return;
		}
		const updated = await tx`
			update cloud_workspaces
			set provider_sandbox_id = ${newName}, sandbox_url = ${newUrl}, sandbox_session_id = null, sandbox_expires_at = null, updated_at = now()
			where id = ${id} and provider_sandbox_id = ${oldName} and status = 'asleep' and deleted_at is null
			returning id`;
		if (updated.length !== 1) throw new Error("the conditional write matched no row");
		say(`SWAPPED ${id}: ${oldName} -> ${newName} at ${new Date().toISOString()}`);
		say(`ROLLBACK: bun run src/admin/rebuild-box.ts rollback --workspace ${id} --old ${oldName} --new ${newName} --old-url '${row.sandbox_url}'  (then retag --box ${oldName} --kind workspace)`);
	});
}

async function rollback(sql: SQL, arg: Arg, say: (line: string) => void) {
	const id = arg("--workspace") ?? "";
	const oldName = arg("--old") ?? "";
	const newName = arg("--new") ?? "";
	const oldUrl = arg("--old-url") ?? "";
	const updated = await sql`
		update cloud_workspaces
		set provider_sandbox_id = ${oldName}, sandbox_url = ${oldUrl}, sandbox_session_id = null, sandbox_expires_at = null, updated_at = now()
		where id = ${id} and provider_sandbox_id = ${newName} and status = 'asleep' and deleted_at is null
		returning id`;
	if (updated.length !== 1) {
		say(`ROLLBACK REFUSED ${id}: the row does not name ${newName} while asleep (stop the workspace first if it is awake)`);
		process.exitCode = 2;
		return;
	}
	say(`ROLLED BACK ${id}: ${newName} -> ${oldName}`);
}
