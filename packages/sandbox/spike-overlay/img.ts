// Image spike helpers. img.ts <cmd> ... ; never prints the registry credential.
import { Sandbox } from "@vercel/sandbox";

const creds = { token: process.env.VERCEL_TOKEN ?? "", teamId: process.env.VERCEL_ORG_ID ?? "", projectId: process.env.OVL_PROJECT_ID ?? "" };
const REGISTRY = "vcr.vercel.com";
const PLACEHOLDER = "proxy-injected-see-network-routing";
const [cmd, ...rest] = process.argv.slice(2);
const guard = (n: string) => { if (!n.startsWith("img-spike-") && !n.startsWith("img2-")) throw new Error(`refusing ${n}`); return n; };
const b64 = (s: string) => Buffer.from(s).toString("base64");

async function mint(): Promise<{ credential: string; prefix: string }> {
	const r = await fetch(`https://api.vercel.com/v1/projects/${creds.projectId}/token?teamId=${creds.teamId}`, {
		method: "POST", headers: { authorization: `Bearer ${creds.token}`, "content-type": "application/json" },
		body: JSON.stringify({ source: "img-spike" }),
	});
	if (!r.ok) throw new Error(`mint: ${r.status}`);
	const { token } = (await r.json()) as { token: string };
	const c = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString()) as { owner?: string; project?: string; exp?: number };
	return { credential: token, prefix: `${REGISTRY}/${c.owner}/${c.project}` };
}

/** The box logs in as oidc:<placeholder>; the egress firewall swaps in the real Basic credential. */
export function vcrPolicy(credential: string): any {
	const from = `Basic ${b64(`oidc:${PLACEHOLDER}`)}`, to = `Basic ${b64(`oidc:${credential}`)}`;
	return { allow: { [REGISTRY]: [{ match: { headers: [{ key: { exact: "authorization" }, value: { exact: from } }] }, transform: [{ headers: { authorization: to } }] }], "*": [] } };
}

async function main() {
	switch (cmd) {
		case "cred-check": {
			const { credential, prefix } = await mint();
			const auth = { authorization: `Basic ${b64(`oidc:${credential}`)}` };
			const v2 = await fetch(`https://${REGISTRY}/v2/`, { headers: auth });
			const tags = await fetch(`https://${prefix}/superset-hostsvc/tags/list`.replace(`https://${REGISTRY}/`, `https://${REGISTRY}/v2/`), { headers: auth });
			const body = tags.ok ? ((await tags.json()) as any).tags?.length : await tags.text();
			console.log(JSON.stringify({ v2: v2.status, tags: tags.status, tagCount: body, prefixSegments: prefix.split("/").length }));
			break;
		}
		case "vcr-policy": {
			const { credential } = await mint();
			const box: any = await Sandbox.get({ ...creds, name: guard(rest[0]), resume: false } as any);
			await box.update({ networkPolicy: vcrPolicy(credential) });
			console.log("policy set; box login: docker login vcr.vercel.com -u oidc -p", PLACEHOLDER);
			break;
		}
		case "prefix": {
			const { prefix } = await mint();
			console.log(prefix);
			break;
		}
		default:
			throw new Error(`unknown ${cmd}`);
	}
}
if (!["manifest"].includes(cmd)) main().catch((e) => { console.error("ERR", e?.message ?? e); process.exit(1); });

export async function regFetch(path: string, init: RequestInit = {}) {
	const { credential, prefix } = await mint();
	const headers = { authorization: `Basic ${b64(`oidc:${credential}`)}`, ...(init.headers as any) };
	return fetch(`https://${REGISTRY}/v2/${prefix.slice(REGISTRY.length + 1)}/${path}`, { ...init, headers });
}
if (cmd === "manifest") {
	const accept = "application/vnd.oci.image.index.v1+json,application/vnd.oci.image.manifest.v1+json,application/vnd.docker.distribution.manifest.v2+json,application/vnd.docker.distribution.manifest.list.v2+json";
	const r = await regFetch(`${rest[0]}/manifests/${rest[1]}`, { headers: { accept } });
	const m: any = await r.json();
	console.log(JSON.stringify({ status: r.status, digest: r.headers.get("docker-content-digest"), mediaType: m.mediaType, layers: m.layers?.length, compressedGB: m.layers ? +(m.layers.reduce((a: number, l: any) => a + l.size, 0) / 1e9).toFixed(2) : null, largestLayerGB: m.layers ? +(Math.max(...m.layers.map((l: any) => l.size)) / 1e9).toFixed(2) : null, layerTypes: [...new Set(m.layers?.map((l: any) => l.mediaType))], manifests: m.manifests?.map((x: any) => [x.platform?.architecture, x.digest]) }));
	process.exit(0);
}
