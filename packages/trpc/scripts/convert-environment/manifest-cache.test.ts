import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ManifestCache } from "./manifest-cache";

test("a base manifest is reused only for the same image digest, wake bundle and agents drive", async () => {
	const cache = new ManifestCache(
		mkdtempSync(join(tmpdir(), "bases-")),
		() => {},
	);
	const key = { digest: "sha256:aa", bundleSha: "b1", agents: "agents-b1" };
	const manifest = (digest: string, tsv: string) => ({
		digest,
		tsv: Buffer.from(tsv),
		status: Buffer.from("status"),
	});
	cache.put(key, manifest(key.digest, "cached"));
	let boots = 0;
	const fresh = (digest: string) => async () => {
		boots++;
		return manifest(digest, "fresh");
	};

	for (const other of [
		{ ...key, digest: "sha256:bb" },
		{ ...key, bundleSha: "b2" },
		{ ...key, agents: null },
	]) {
		expect((await cache.get(other, fresh(other.digest))).tsv.toString()).toBe(
			"fresh",
		);
	}
	expect(boots).toBe(3);
	expect(cache.disabled).toBe(false);
});
