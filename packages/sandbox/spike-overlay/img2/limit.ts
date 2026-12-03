// limit.ts <repo> <gb>: uploads a random blob of <gb> GB in 256 MB chunks and prints exactly what VCR answers.
import { createHash, randomBytes } from "node:crypto";

const creds = { token: process.env.VERCEL_TOKEN ?? "", teamId: process.env.VERCEL_ORG_ID ?? "", projectId: process.env.OVL_PROJECT_ID ?? "" };
const [repo, gbArg] = process.argv.slice(2);
if (!repo.startsWith("img2-")) throw new Error("repo must start with img2-");
const r0 = await fetch(`https://api.vercel.com/v1/projects/${creds.projectId}/token?teamId=${creds.teamId}`, { method: "POST", headers: { authorization: `Bearer ${creds.token}`, "content-type": "application/json" }, body: JSON.stringify({ source: "img2-limit" }) });
const { token } = (await r0.json()) as { token: string };
const c = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
const base = `https://vcr.vercel.com/v2/${c.owner}/${c.project}/${repo}`;
const auth = { authorization: `Basic ${Buffer.from(`oidc:${token}`).toString("base64")}` };
const abs = (l: string) => (l.startsWith("http") ? l : `https://vcr.vercel.com${l}`);
const size = Math.round(Number(gbArg) * 1024 ** 3), CHUNK = process.argv[4] === "single" ? size : 256 * 1024 * 1024;
const hash = createHash("sha256");
const s = await fetch(`${base}/blobs/uploads/`, { method: "POST", headers: auth });
console.log("start", s.status);
let url = abs(s.headers.get("location")!);
if (process.argv[4] === "single") {
	const f = Bun.file(process.argv[5]);
	for await (const ch of f.stream()) hash.update(ch);
	const t = Date.now();
	const r = await fetch(url, { method: "PATCH", body: f, headers: { ...auth, "content-type": "application/octet-stream" } }).catch((e) => ({ status: 0, text: async () => String(e) }) as any);
	console.log(`single PATCH of ${(f.size / 1024 ** 3).toFixed(2)} GiB: HTTP ${r.status} after ${Date.now() - t} ms ${(await r.text()).slice(0, 300)}`);
	if (r.status !== 202) process.exit(0);
	url = abs(r.headers.get("location")!);
} else for (let off = 0; off < size; off += CHUNK) {
	const part = randomBytes(Math.min(CHUNK, size - off)); hash.update(part);
	const r = await fetch(url, { method: "PATCH", body: part, headers: { ...auth, "content-type": "application/octet-stream", "content-range": `${off}-${off + part.length - 1}` } });
	if (r.status !== 202) { console.log(`patch at ${(off / 1024 ** 3).toFixed(2)} GiB: HTTP ${r.status} ${(await r.text()).slice(0, 400)}`); process.exit(0); }
	url = abs(r.headers.get("location")!);
}
const done = await fetch(`${url}${url.includes("?") ? "&" : "?"}digest=sha256:${hash.digest("hex")}`, { method: "PUT", headers: auth });
console.log(`put after ${(size / 1024 ** 3).toFixed(2)} GiB: HTTP ${done.status} ${(await done.text()).slice(0, 400)}`);
