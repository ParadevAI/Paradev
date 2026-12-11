import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	decryptWithKeyInfo,
	encrypt,
	tokenKeyMaterials,
	tokenKeySource,
} from "./auth-token-crypto";

const realConf = tokenKeySource.sandboxConf;
afterEach(() => {
	tokenKeySource.sandboxConf = realConf;
});

describe("auth token key", () => {
	test("a cloud box's token opens after its machine-id changes; a person's machine still uses its machine-id", () => {
		const sealed = encrypt(
			"token",
			tokenKeyMaterials("ws-1", () => "old"),
		);
		expect(
			decryptWithKeyInfo(
				sealed,
				tokenKeyMaterials("ws-1", () => "new"),
			),
		).toEqual({ plaintext: "token", staleKey: false });

		const desktop = encrypt(
			"token",
			tokenKeyMaterials("", () => "laptop"),
		);
		expect(() =>
			decryptWithKeyInfo(
				desktop,
				tokenKeyMaterials("", () => "other"),
			),
		).toThrow();
	});

	test("a token written with the machine-id key before this change still opens on a cloud box, marked to be written again", () => {
		const legacy = encrypt(
			"token",
			tokenKeyMaterials("", () => "image"),
		);
		expect(
			decryptWithKeyInfo(
				legacy,
				tokenKeyMaterials("ws-1", () => "image"),
			),
		).toEqual({ plaintext: "token", staleKey: true });
	});

	test("the workspace id comes from the box's sandbox.conf, whatever the process's env says", () => {
		const dir = mkdtempSync(join(tmpdir(), "token-key-"));
		tokenKeySource.sandboxConf = join(dir, "sandbox.conf");
		expect(tokenKeyMaterials(undefined, () => "m")).toEqual(["m"]);
		writeFileSync(
			tokenKeySource.sandboxConf,
			"SUPERSET_API_URL='https://api'\nSUPERSET_SANDBOX_WORKSPACE_ID='ws-9'\n",
		);
		expect(tokenKeyMaterials(undefined, () => "m")).toEqual([
			"cloud-workspace:ws-9",
			"m",
		]);
	});
});
