// PR 2 acceptance on a GitHub runner, not part of the PR: a cold build, then a one-line source change, each with
// its golden and a box from the golden checked against the commit. No database on the runner, so no build row.
import { Sandbox } from "@vercel/sandbox";

process.env.SKIP_ENV_VALIDATION = "1";
// The store module opens a client at import; the runner never writes a row.
process.env.DATABASE_URL ??= "postgresql://unused:unused@localhost/unused";
const { buildEnvironmentImage } = await import("../src/environments/environment-image");
const { createImageGolden } = await import("../src/environments/image-golden");
const { SANDBOX_IMAGE_NAME } = await import("@superset/shared/constants");
const { loginToRegistry } = await import("../src/registry");

const credentials = {
	token: process.env.VERCEL_SANDBOX_TOKEN ?? "",
	teamId: process.env.VERCEL_SANDBOX_TEAM_ID ?? "",
	projectId: process.env.VERCEL_SANDBOX_PROJECT_ID ?? "",
};
const checkout = (await Bun.$`git rev-parse --show-toplevel`.text()).trim();
const results: Record<string, unknown>[] = [];

async function round(label: string) {
	const commit = (await Bun.$`git -C ${checkout} rev-parse HEAD`.text()).trim();
	let t = Date.now();
	const digest = await buildEnvironmentImage({ checkout, baseTag: "latest", tag: `ovl-slice-gh-${label}`, cacheTag: "ovl-slice-gh-cache" });
	const buildS = (Date.now() - t) / 1000;
	const repository = `${await loginToRegistry()}/${SANDBOX_IMAGE_NAME}`;
	const manifest = JSON.parse(await Bun.$`docker buildx imagetools inspect --raw ${`${repository}@${digest}`}`.text()) as { layers: { size: number }[] };
	const layersGB = manifest.layers.map((layer) => +(layer.size / 1e9).toFixed(2));
	t = Date.now();
	const golden = `ovl-slice-gh-golden-${label}`;
	const snapshot = await createImageGolden({ name: golden, image: `${SANDBOX_IMAGE_NAME}@${digest}`, credentials });
	const goldenS = (Date.now() - t) / 1000;
	const box = await Sandbox.create({ ...credentials, name: `ovl-slice-gh-check-${label}`, source: { type: "snapshot", snapshotId: snapshot }, region: "sfo1", timeout: 10 * 60_000 } as never);
	const run = async (cmd: string) => {
		const r = await box.runCommand("bash", ["-lc", cmd]);
		return `${await r.stdout()}${await r.stderr()}`.trim();
	};
	const head = await run("git -C /workspace rev-parse HEAD");
	const install = await run("cd /workspace && bun install --frozen-lockfile --ignore-scripts 2>&1 | tail -1");
	await box.delete();
	await (await Sandbox.get({ ...credentials, name: golden } as never)).delete({ deleteOrphanSnapshots: true } as never);
	const row = { label, commit, digest, snapshot, buildS, goldenS, layers: layersGB.length, maxLayerGB: Math.max(...layersGB), totalGB: +layersGB.reduce((a, b) => a + b, 0).toFixed(2), headMatches: head === commit, install };
	console.log("RESULT", JSON.stringify(row));
	results.push(row);
}

await round("cold");
await Bun.$`echo "// ovl-slice one-line change" >> ${checkout}/packages/shared/src/constants.ts`;
await Bun.$`git -C ${checkout} -c user.name=ovl -c user.email=ovl@example.com commit -q -am "ovl-slice one-line change"`.quiet();
await round("src");
console.log("SUMMARY", JSON.stringify(results));
process.exit(0);
