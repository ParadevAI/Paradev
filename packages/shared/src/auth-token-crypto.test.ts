import { afterEach, describe, expect, spyOn, test } from "bun:test";
import * as crypto from "node:crypto";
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

	test("reads of one file derive its key once; a file written again derives a new one", () => {
		const scrypt = spyOn(crypto, "scryptSync");
		try {
			const first = encrypt("first", ["machine"]);
			expect(decryptWithKeyInfo(first, ["machine"]).plaintext).toBe("first");
			expect(decryptWithKeyInfo(first, ["machine"]).plaintext).toBe("first");
			expect(scrypt).toHaveBeenCalledTimes(1);

			const second = encrypt("second", ["machine"]);
			expect(decryptWithKeyInfo(second, ["machine"]).plaintext).toBe("second");
			expect(scrypt).toHaveBeenCalledTimes(2);
		} finally {
			scrypt.mockRestore();
		}
	});

	test("a file whose key is cached still does not open with another material", () => {
		const sealed = encrypt("token", ["machine"]);
		expect(() => decryptWithKeyInfo(sealed, ["other"])).toThrow();
		expect(() => decryptWithKeyInfo(sealed, ["other"])).toThrow();
		expect(decryptWithKeyInfo(sealed, ["machine"]).plaintext).toBe("token");
	});

	test("the oldest key is dropped after four newer ones, and its file still opens", () => {
		const scrypt = spyOn(crypto, "scryptSync");
		try {
			const oldest = encrypt("oldest", ["machine"]);
			for (let i = 0; i < 4; i++) encrypt("newer", ["machine"]);
			expect(scrypt).toHaveBeenCalledTimes(5);
			expect(decryptWithKeyInfo(oldest, ["machine"]).plaintext).toBe("oldest");
			expect(scrypt).toHaveBeenCalledTimes(6);
		} finally {
			scrypt.mockRestore();
		}
	});
});
