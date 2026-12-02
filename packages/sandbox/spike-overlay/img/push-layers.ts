// push-layers.ts <prefix> <base-repo> <base-digest> <target-repo> <tag> <layers.json>
// A registry client for the no-docker path: mounts the base layers, uploads ours, writes config and manifest.
// The box only holds a placeholder credential; the egress firewall swaps in the real one.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const [prefix, baseRepo, baseDigest, target, tag, layersPath] = process.argv.slice(2);
const host = "https://vcr.vercel.com";
const ns = prefix.replace("vcr.vercel.com/", "");
const auth = `Basic ${Buffer.from("oidc:proxy-injected-see-network-routing").toString("base64")}`;
const OCI_MANIFEST = "application/vnd.oci.image.manifest.v1+json";
const t0 = performance.now(); const ms = () => Math.round(performance.now() - t0);
const req = (path: string, init: RequestInit = {}) => fetch(path.startsWith("http") ? path : `${host}/v2/${path}`, { ...init, headers: { authorization: auth, ...(init.headers as any) } });
const loc = (r: Response) => { const l = r.headers.get("location")!; return l.startsWith("http") ? l : `${host}${l}`; };

async function upload(repo: string, digest: string, body: Blob | Uint8Array) {
	const head = await req(`${ns}/${repo}/blobs/${digest}`, { method: "HEAD" });
	if (head.ok) return "exists";
	const start = await req(`${ns}/${repo}/blobs/uploads/`, { method: "POST" });
	if (start.status !== 202) throw new Error(`upload start ${start.status} ${await start.text()}`);
	let url = loc(start);
	const size = body instanceof Blob ? body.size : body.length;
	const CHUNK = 256 * 1024 * 1024;
	for (let off = 0; off < size; off += CHUNK) {
		const part = body.slice(off, Math.min(size, off + CHUNK));
		const r = await req(url, { method: "PATCH", body: part, headers: { "content-type": "application/octet-stream", "content-range": `${off}-${Math.min(size, off + CHUNK) - 1}` } });
		if (r.status !== 202) throw new Error(`patch ${r.status} ${await r.text()}`);
		url = loc(r);
	}
	const done = await req(`${url}${url.includes("?") ? "&" : "?"}digest=${digest}`, { method: "PUT" });
	if (done.status !== 201) throw new Error(`put ${done.status} ${await done.text()}`);
	return "uploaded";
}

const mf: any = await (await req(`${ns}/${baseRepo}/manifests/${baseDigest}`, { headers: { accept: OCI_MANIFEST } })).json();
const config: any = await (await req(`${ns}/${baseRepo}/blobs/${mf.config.digest}`)).json();
const timing: Record<string, number> = {};
let mounted = 0;
for (const l of mf.layers) {
	const r = await req(`${ns}/${target}/blobs/uploads/?mount=${l.digest}&from=${ns}/${baseRepo}`, { method: "POST" });
	if (r.status === 201) mounted++;
	else { await r.body?.cancel(); await upload(target, l.digest, new Uint8Array(await (await req(`${ns}/${baseRepo}/blobs/${l.digest}`)).arrayBuffer())); }
}
timing.base_ms = ms();
const ours = JSON.parse(readFileSync(layersPath, "utf8")) as { file: string; digest: string; diff_id: string; size: number; name: string }[];
for (const l of ours) { await upload(target, l.digest, Bun.file(l.file)); timing[`layer_${l.name}_ms`] = ms(); }
config.rootfs.diff_ids.push(...ours.map((l) => l.diff_id));
config.history = [...(config.history ?? []), ...ours.map((l) => ({ created: new Date().toISOString(), created_by: `img-spike capture ${l.name}` }))];
const cfg = Buffer.from(JSON.stringify(config));
const cfgDigest = `sha256:${createHash("sha256").update(cfg).digest("hex")}`;
await upload(target, cfgDigest, cfg);
const manifest = { schemaVersion: 2, mediaType: OCI_MANIFEST, config: { mediaType: mf.config.mediaType, digest: cfgDigest, size: cfg.length },
	layers: [...mf.layers, ...ours.map((l) => ({ mediaType: "application/vnd.oci.image.layer.v1.tar+zstd", digest: l.digest, size: l.size }))] };
const body = Buffer.from(JSON.stringify(manifest));
const put = await req(`${ns}/${target}/manifests/${tag}`, { method: "PUT", body, headers: { "content-type": OCI_MANIFEST } });
if (put.status !== 201) throw new Error(`manifest ${put.status} ${await put.text()}`);
console.log(JSON.stringify({ digest: put.headers.get("docker-content-digest") ?? `sha256:${createHash("sha256").update(body).digest("hex")}`, mountedBaseLayers: mounted, baseLayers: mf.layers.length, ourLayers: ours.length, ...timing, total_ms: ms() }));
