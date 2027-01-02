import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { installGrok, removeStaleGrokStaging } from "./install-grok";

const BINARY = "Grok Build test binary";
const SHA = createHash("sha256").update(BINARY).digest("hex");
const FEED = "https://x.ai/cli/unified";
let binDir: string;

beforeEach(() => {
	binDir = fs.mkdtempSync(path.join(os.tmpdir(), "grok-install-test-"));
});
afterEach(() => {
	fs.rmSync(binDir, { recursive: true, force: true });
});

function fixture(cpu = "aarch64", manifest?: string) {
	const asset = `agent-host-2.0.31-macos-${cpu}`;
	return {
		fetch: async (url: string) => {
			if (url === `${FEED}/latest`) return new Response("2.0.31\n");
			if (url === `${FEED}/${asset}.sha256`)
				return new Response(manifest ?? `${SHA}  ${asset}\n`);
			if (url === `${FEED}/${asset}`) return new Response(BINARY);
			return new Response(null, { status: 404 });
		},
		arch: "arm64" as const,
		installedPath: path.join(binDir, "grok"),
		verifySignature: mock(
			async (file: string) => fs.readFileSync(file, "utf8") === BINARY,
		),
		readVersion: mock(
			async (file: string): Promise<string | null> =>
				fs.readFileSync(file, "utf8") === BINARY ? "2.0.31" : null,
		),
	};
}

test.each([
	["arm64", "aarch64"],
	["x64", "x86_64"],
] as const)("installs the verified %s release as grok alone", async (arch, cpu) => {
	const options = fixture(cpu);
	expect(await installGrok({ ...options, arch })).toEqual({
		stage: "done",
		version: "2.0.31",
		path: options.installedPath,
	});
	expect(options.verifySignature).toHaveBeenCalledTimes(1);
	expect(options.verifySignature).not.toHaveBeenCalledWith(
		options.installedPath,
	);
	expect(options.readVersion.mock.calls).toEqual(
		options.verifySignature.mock.calls,
	);
	expect(fs.readdirSync(binDir)).toEqual(["grok"]);
	expect(fs.readFileSync(options.installedPath, "utf8")).toBe(BINARY);
});

test("accepts a digest without a filename", async () => {
	expect((await installGrok(fixture("aarch64", `${SHA}\n`))).stage).toBe(
		"done",
	);
});

test("rejects a digest for a different binary", async () => {
	expect(
		await installGrok(fixture("aarch64", `${SHA}  another-asset\n`)),
	).toEqual({
		stage: "failed",
		reason: "checksum",
	});
});

test("removes only interrupted Grok downloads from the managed bin directory", async () => {
	const stale = fs.mkdtempSync(path.join(binDir, ".grok-staging-"));
	fs.writeFileSync(path.join(stale, "grok"), "incomplete");
	const backup = path.join(binDir, ".grok-backup");
	fs.mkdirSync(backup);
	fs.writeFileSync(path.join(backup, "grok"), "backup");
	fs.symlinkSync(backup, path.join(binDir, ".grok-staging-xY3m4p"), "dir");
	const { installedPath } = fixture();
	fs.writeFileSync(installedPath, "installed");
	await removeStaleGrokStaging(installedPath);
	expect(fs.existsSync(stale)).toBe(false);
	expect(fs.readFileSync(installedPath, "utf8")).toBe("installed");
	expect(fs.readFileSync(path.join(backup, "grok"), "utf8")).toBe("backup");
});

test("rejects a mismatched Grok digest before the binary runs", async () => {
	const options = fixture("aarch64", "0".repeat(64));
	expect(await installGrok(options)).toEqual({
		stage: "failed",
		reason: "checksum",
	});
	expect(options.readVersion).not.toHaveBeenCalled();
	expect(fs.readdirSync(binDir)).toEqual([]);
});

test("never runs a binary that failed the Grok signing check", async () => {
	const options = fixture();
	options.verifySignature.mockResolvedValue(false);
	expect(await installGrok(options)).toEqual({
		stage: "failed",
		reason: "signature",
	});
	expect(options.readVersion).not.toHaveBeenCalled();
	expect(fs.readdirSync(binDir)).toEqual([]);
});

test("keeps the prior managed Grok if the new version is wrong", async () => {
	const options = fixture();
	fs.writeFileSync(options.installedPath, "previous");
	options.readVersion.mockResolvedValue("2.0.30");
	expect(await installGrok(options)).toEqual({
		stage: "failed",
		reason: "install",
	});
	expect(fs.readFileSync(options.installedPath, "utf8")).toBe("previous");
});
