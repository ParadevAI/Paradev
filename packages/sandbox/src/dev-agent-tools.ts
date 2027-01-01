// Publishes a released bundle's agent-tools drive, with the CDN bundle's agents, into a dev project.
// The configured id must be a `prj_` id: Vercel also finds production's project by its name.
import { join } from "node:path";
import {
	PRODUCTION_SANDBOX_PROJECT_ID,
	SANDBOX_ASSET_BASE_URL,
} from "@superset/shared/sandbox/contract";
import { isSandboxRegionId } from "@superset/shared/sandbox/regions";
import * as tools from "./agent-tools";
import { assetsSchema, loadAssets, SHA256, sha256 } from "./manifest";

const [bundleSha = "", region = "sfo1"] = process.argv.slice(2);
const projectId = process.env.VERCEL_SANDBOX_PROJECT_ID ?? "";
if (!SHA256.test(bundleSha) || !isSandboxRegionId(region))
	throw new Error("usage: dev-agent-tools <bundle sha256> [region]");
if (
	!projectId.startsWith("prj_") ||
	projectId === PRODUCTION_SANDBOX_PROJECT_ID
)
	throw new Error("VERCEL_SANDBOX_PROJECT_ID must be a dev project");
const url = `${SANDBOX_ASSET_BASE_URL}/${bundleSha}.tar.gz`;
const tarball = await (await fetch(url)).bytes();
if (sha256(tarball) !== bundleSha) throw new Error(`${url} is not that bundle`);
const tsv = Bun.spawnSync(["tar", "-xzO", "./drive-assets.tsv"], {
	stdin: tarball,
}).stdout.toString();
const local = loadAssets(join(import.meta.dir, "..", "bundle", "assets.json"));
const assets = assetsSchema.parse(
	Object.fromEntries(
		tsv
			.trim()
			.split("\n")
			.map((line) => {
				const [name = "", sha = ""] = line.split("\t");
				return [name, { sha256: sha, suffix: local[name]?.suffix ?? "" }];
			}),
	),
);
const host = tools.vercelDriveHost({
	token: process.env.VERCEL_SANDBOX_TOKEN ?? "",
	teamId: process.env.VERCEL_SANDBOX_TEAM_ID ?? "",
	projectId,
});
const result = await tools.publishAgentToolsDrive({
	host,
	region,
	bundleSha,
	assets,
	tools: tools.AGENT_TOOLS.filter(({ name }) => assets[name]),
});
for (const line of tools.describeAgentToolsPublish(
	[{ region, result }],
	assets,
))
	console.log(line);
