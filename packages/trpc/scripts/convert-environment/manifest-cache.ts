import {
	appendFileSync,
	existsSync,
	mkdirSync,
	readFileSync,
	renameSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { Manifest } from "./convert";

/** Hits that still boot a fresh base and must match the cached manifest. */
const PROVEN_AFTER = 2;

/**
 * Every boot writes its own CA bundle, which the root diff copies from the box in any case
 * (rule "golden"). colord makes its databases after boot.done, so a base may hash them or not;
 * either way the new box gets a usable copy, from the box or from colord's next start.
 */
const PER_BOOT =
	/^(\/etc\/ssl\/certs\/(ca-certificates\.crt|java\/cacerts)|\/var\/lib\/colord\/[^\t]*)\t.*\n/gm;
const sameManifest = (a: Buffer, b: Buffer) =>
	a.toString().replace(PER_BOOT, "") === b.toString().replace(PER_BOOT, "");

function firstDifference(made: Manifest, cached: Manifest): string {
	if (made.digest !== cached.digest) return `digest ${made.digest}`;
	if (!made.status.equals(cached.status)) return "dpkg status";
	if (!made.accounts.equals(cached.accounts)) return "account files";
	if (!made.lists.equals(cached.lists)) return "dpkg lists";
	const fresh = made.tsv.toString().replace(PER_BOOT, "").split("\n");
	const kept = cached.tsv.toString().replace(PER_BOOT, "").split("\n");
	const length = Math.max(fresh.length, kept.length);
	const at =
		Array.from({ length }, (_, i) => i).find((i) => fresh[i] !== kept[i]) ??
		length;
	return `first at ${(fresh[at] ?? kept[at] ?? "").split("\t")[0]}`;
}

/**
 * What a base boot puts in its manifest. The boot's organization, repository and branch are not
 * in it: they reach only /etc/superset and /workspace, which the manifest skips.
 */
export type CacheKey = {
	digest: string;
	bundleSha: string;
	agents: string | null;
	region: string;
	/** sha256 of rootdiff.py, which writes the manifest. */
	script: string;
};

export const cacheKey = (key: CacheKey) =>
	new Bun.CryptoHasher("sha256")
		.update(
			[
				key.digest,
				key.bundleSha,
				key.agents ?? "-",
				key.region,
				key.script,
			].join(" "),
		)
		.digest("hex");

/** Base manifests shared by the runs of one batch dir; parallel runs write by rename. */
export class ManifestCache {
	constructor(
		private readonly dir: string,
		private readonly log: (line: string) => void,
	) {
		mkdirSync(dir, { recursive: true });
	}

	private file = (name: string) => join(this.dir, name);

	private write(name: string, content: Buffer | string) {
		const staged = this.file(`${name}.${process.pid}.tmp`);
		writeFileSync(staged, content);
		renameSync(staged, this.file(name));
	}

	get disabled(): boolean {
		return existsSync(this.file("disabled"));
	}

	put(key: CacheKey, manifest: Manifest): void {
		if (this.disabled) return;
		const id = cacheKey(key);
		this.write(`${id}.status`, manifest.status);
		this.write(`${id}.accounts`, manifest.accounts);
		this.write(`${id}.lists`, manifest.lists);
		this.write(`${id}.tsv`, manifest.tsv);
	}

	async get(key: CacheKey, fresh: () => Promise<Manifest>): Promise<Manifest> {
		const id = cacheKey(key);
		const short = `${key.digest.slice(7, 19)}/${key.bundleSha.slice(0, 12)}`;
		if (
			this.disabled ||
			!existsSync(this.file(`${id}.tsv`)) ||
			!existsSync(this.file(`${id}.accounts`)) ||
			!existsSync(this.file(`${id}.lists`))
		) {
			const made = await fresh();
			this.put(key, made);
			return made;
		}
		const cached = {
			digest: key.digest,
			tsv: readFileSync(this.file(`${id}.tsv`)),
			status: readFileSync(this.file(`${id}.status`)),
			accounts: readFileSync(this.file(`${id}.accounts`)),
			lists: readFileSync(this.file(`${id}.lists`)),
		};
		appendFileSync(this.file(`${id}.hits`), "x\n");
		const hit = statSync(this.file(`${id}.hits`)).size / 2;
		if (hit > PROVEN_AFTER) {
			this.log(`  base      ${short} from the cache`);
			return cached;
		}
		const made = await fresh();
		if (
			made.digest === cached.digest &&
			sameManifest(made.tsv, cached.tsv) &&
			made.status.equals(cached.status) &&
			made.accounts.equals(cached.accounts) &&
			made.lists.equals(cached.lists)
		) {
			this.log(
				`  base      ${short} hit ${hit}/${PROVEN_AFTER} equals a fresh boot`,
			);
			return made;
		}
		const reason = `hit ${hit} of ${short} differs from a fresh boot: ${firstDifference(made, cached)}`;
		this.write(`${id}.fresh-${hit}.tsv`, made.tsv);
		this.write(`${id}.fresh-${hit}.status`, made.status);
		writeFileSync(this.file("disabled"), `${reason}\n`);
		this.log(`  base      cache DISABLED for this batch: ${reason}`);
		return made;
	}
}
