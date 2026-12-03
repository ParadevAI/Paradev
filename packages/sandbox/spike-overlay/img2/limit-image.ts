// limit-image.ts <repo> <tag> <layer.tar.zst> <diff_id>: pushes a one-layer linux/amd64 image and prints VCR's answers.
import { createHash } from "node:crypto";
import { statSync } from "node:fs";

const creds = { token: process.env.VERCEL_TOKEN ?? "", teamId: process.env.VERCEL_ORG_ID ?? "", projectId: process.env.OVL_PROJECT_ID ?? "" };
const [repo, tag, layerPath, diffId] = process.argv.slice(2);
if (!repo.startsWith("img2-")) throw new Error("repo must start with img2-");
const r0 = await fetch(`https://api.vercel.com/v1/projects/${creds.projectId}/token?teamId=${creds.teamId}`, { method: "POST", headers: { authorization: `Bearer ${creds.token}`, "content-type": "application/json" }, body: JSON.stringify({ source: "img2-limit" }) });
const { token } = (await r0.json()) as { token: string };
const c = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
const base = `https://vcr.vercel.com/v2/${c.owner}/${c.project}/${repo}`;
const auth = { authorization: `Basic ${Buffer.from(`oidc:${token}`).toString("base64")}` };
const abs = (l: string) => (l.startsWith("http") ? l : `https://vcr.vercel.com${l}`);

async function upload(body: Blob, digest: string) {
	const s = await fetch(`${base}/blobs/uploads/`, { method: "POST", headers: auth });
	let url = abs(s.headers.get("location")!);
	const CHUNK = 256 * 1024 * 1024;
	for (let off = 0; off < body.size; off += CHUNK) {
		const end = Math.min(body.size, off + CHUNK);
		const r = await fetch(url, { method: "PATCH", body: body.slice(off, end), headers: { ...auth, "content-type": "application/octet-stream", "content-range": `${off}-${end - 1}` } });
		if (r.status !== 202) throw new Error(`patch ${r.status} ${await r.text()}`);
		url = abs(r.headers.get("location")!);
	}
	const d = await fetch(`${url}${url.includes("?") ? "&" : "?"}digest=${digest}`, { method: "PUT", headers: auth });
	return d.status;
}

const file = Bun.file(layerPath);
const h = createHash("sha256");
for await (const chunk of file.stream()) h.update(chunk);
const layerDigest = `sha256:${h.digest("hex")}`;
console.log("layer", (statSync(layerPath).size / 1e9).toFixed(3), "GB upload", await upload(file, layerDigest));
const config = Buffer.from(JSON.stringify({ architecture: "amd64", os: "linux", config: {}, rootfs: { type: "layers", diff_ids: [diffId] } }));
const cfgDigest = `sha256:${createHash("sha256").update(config).digest("hex")}`;
console.log("config upload", await upload(new Blob([config]), cfgDigest));
const manifest = JSON.stringify({ schemaVersion: 2, mediaType: "application/vnd.oci.image.manifest.v1+json",
	config: { mediaType: "application/vnd.oci.image.config.v1+json", digest: cfgDigest, size: config.length },
	layers: [{ mediaType: "application/vnd.oci.image.layer.v1.tar+zstd", digest: layerDigest, size: statSync(layerPath).size }] });
const put = await fetch(`${base}/manifests/${tag}`, { method: "PUT", body: manifest, headers: { ...auth, "content-type": "application/vnd.oci.image.manifest.v1+json" } });
console.log(`manifest PUT: HTTP ${put.status} ${(await put.text()).slice(0, 400)} digest=${put.headers.get("docker-content-digest")}`);
