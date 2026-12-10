import { describe, expect, test } from "bun:test";
import {
	decryptWithKeyInfo,
	encrypt,
	tokenKeyMaterials,
} from "./auth-token-crypto";

const cloudBox = { SUPERSET_SANDBOX_WORKSPACE_ID: "ws-1" };

describe("auth token key", () => {
	test("a cloud box's token opens after its machine-id changes; a person's machine still uses its machine-id", () => {
		const sealed = encrypt(
			"token",
			tokenKeyMaterials(cloudBox, () => "old-image"),
		);
		expect(
			decryptWithKeyInfo(
				sealed,
				tokenKeyMaterials(cloudBox, () => "new-image"),
			),
		).toEqual({ plaintext: "token", staleKey: false });

		const desktop = encrypt(
			"token",
			tokenKeyMaterials({}, () => "laptop"),
		);
		expect(() =>
			decryptWithKeyInfo(
				desktop,
				tokenKeyMaterials({}, () => "other"),
			),
		).toThrow();
	});

	test("a token written with the machine-id key before this change still opens on a cloud box, marked to be written again", () => {
		const legacy = encrypt(
			"token",
			tokenKeyMaterials({}, () => "image"),
		);
		expect(
			decryptWithKeyInfo(
				legacy,
				tokenKeyMaterials(cloudBox, () => "image"),
			),
		).toEqual({ plaintext: "token", staleKey: true });
	});
});
