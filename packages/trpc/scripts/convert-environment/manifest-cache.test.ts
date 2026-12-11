import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ManifestCache } from "./manifest-cache";

const key = {
	digest: "sha256:aa",
	bundleSha: "b1",
	agents: "agents-b1",
	region: "iad1",
	script: "s1",
};
const manifest = (digest: string, tsv: string) => ({
	digest,
	tsv: Buffer.from(tsv),
	status: Buffer.from("status"),
	accounts: Buffer.from("{}"),
	lists: Buffer.from(""),
});
const newCache = () => {
	const dir = mkdtempSync(join(tmpdir(), "bases-"));
	return { dir, cache: new ManifestCache(dir, () => {}) };
};

test("a base manifest is reused only for the same image digest, wake bundle, agents drive, region and manifest script", async () => {
	const { cache } = newCache();
	cache.put(key, manifest(key.digest, "cached"));
	let boots = 0;
	const fresh = (digest: string) => async () => {
		boots++;
		return manifest(digest, "fresh");
	};

	const others = [
		{ ...key, digest: "sha256:bb" },
		{ ...key, bundleSha: "b2" },
		{ ...key, agents: null },
		{ ...key, region: "sfo1" },
		{ ...key, script: "s2" },
	];
	for (const other of others) {
		expect((await cache.get(other, fresh(other.digest))).tsv.toString()).toBe(
			"fresh",
		);
	}
	expect(boots).toBe(others.length);
	expect(cache.disabled).toBe(false);
});

test("a proving hit that differs from its fresh boot disables the cache and keeps the fresh manifest", async () => {
	const { dir, cache } = newCache();
	cache.put(key, manifest(key.digest, "/etc/a\tcached\n"));

	const made = await cache.get(key, async () =>
		manifest(key.digest, "/etc/a\tfresh\n"),
	);

	expect(made.tsv.toString()).toBe("/etc/a\tfresh\n");
	expect(cache.disabled).toBe(true);
	expect(readFileSync(join(dir, "disabled"), "utf8")).toContain(
		"first at /etc/a",
	);
	let booted = false;
	await cache.get(key, async () => {
		booted = true;
		return manifest(key.digest, "/etc/a\tfresh\n");
	});
	expect(booted).toBe(true);
});
