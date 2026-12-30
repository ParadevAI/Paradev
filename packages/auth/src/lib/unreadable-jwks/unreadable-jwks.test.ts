import { describe, expect, test } from "bun:test";
import { symmetricEncrypt } from "better-auth/crypto";
import { assertWorkspaceBranch, unreadableJwkIds } from "./unreadable-jwks";

const encryptedWith = async (secret: string) =>
	JSON.stringify(
		await symmetricEncrypt({ key: secret, data: '{"kty":"RSA"}' }),
	);

describe("unreadableJwkIds", () => {
	test("selects only the keys another secret encrypted", async () => {
		const keys = [
			{ id: "inherited", privateKey: await encryptedWith("parent-secret") },
			{ id: "own", privateKey: await encryptedWith("workspace-secret") },
		];

		expect(await unreadableJwkIds(keys, "workspace-secret")).toEqual([
			"inherited",
		]);
	});
});

describe("assertWorkspaceBranch", () => {
	const workspace = {
		id: "br-workspace",
		default: false,
		protected: false,
		parent_id: "br-production",
	};

	test("accepts the workspace's own branch", () => {
		expect(() =>
			assertWorkspaceBranch("br-workspace", workspace),
		).not.toThrow();
	});

	test.each([
		["a database on another branch", "br-production", workspace],
		["a database that is not on Neon", null, workspace],
		["the default branch", "br-workspace", { ...workspace, default: true }],
		["a protected branch", "br-workspace", { ...workspace, protected: true }],
		["a root branch", "br-workspace", { ...workspace, parent_id: null }],
	])("refuses %s", (_case, connectedBranchId, branch) => {
		expect(() => assertWorkspaceBranch(connectedBranchId, branch)).toThrow();
	});
});
