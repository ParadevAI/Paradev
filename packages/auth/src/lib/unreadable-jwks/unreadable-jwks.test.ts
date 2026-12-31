import { describe, expect, test } from "bun:test";
import { symmetricEncrypt } from "better-auth/crypto";
import { dropUnreadableJwks } from "./unreadable-jwks";

const SECRET = "workspace-secret";

const encryptedWith = async (secret: string) =>
	JSON.stringify(
		await symmetricEncrypt({ key: secret, data: '{"kty":"RSA"}' }),
	);

const inherited = {
	id: "inherited",
	privateKey: await encryptedWith("parent-secret"),
};
const own = { id: "own", privateKey: await encryptedWith(SECRET) };

const workspaceEnv = {
	NODE_ENV: "development",
	BETTER_AUTH_SECRET: SECRET,
	NEON_BRANCH_ID: "br-workspace",
	NEON_PROJECT_ID: "project",
	SUPERSET_WORKSPACE_NAME: "workspace",
};

const workspaceBranch = {
	id: "br-workspace",
	name: "workspace",
	default: false,
	protected: false,
	parent_id: "br-production",
};

function setup({
	env = {},
	branch = {},
	connectedBranchId = "br-workspace",
	keys = [inherited, own],
	signingKeys = async () => keys,
	timeoutMs,
}: {
	env?: Partial<Record<keyof typeof workspaceEnv, string | undefined>>;
	branch?: Record<string, unknown>;
	connectedBranchId?: string | null;
	keys?: { id: string; privateKey: string }[];
	signingKeys?: () => Promise<{ id: string; privateKey: string }[]>;
	timeoutMs?: number;
} = {}) {
	const deletes: string[][] = [];
	const run = () =>
		dropUnreadableJwks({
			env: { ...workspaceEnv, ...env },
			fetchNeonBranch: async () => ({ ...workspaceBranch, ...branch }),
			database: {
				connectedBranchId: async () => connectedBranchId,
				signingKeys,
				deleteSigningKeys: async (ids) => {
					deletes.push(ids);
				},
			},
			secret: SECRET,
			timeoutMs,
		});
	return { run, deletes };
}

describe("dropUnreadableJwks", () => {
	test("removes only the keys another secret encrypted", async () => {
		const { run, deletes } = setup();

		expect(await run()).toMatchObject({ removed: 1, total: 2 });
		expect(deletes).toEqual([["inherited"]]);
	});

	test("deletes nothing when every key is readable", async () => {
		const { run, deletes } = setup({ keys: [own] });

		expect(await run()).toMatchObject({ removed: 0, total: 1 });
		expect(deletes).toEqual([]);
	});

	test.each([
		["not JSON", "not-json"],
		["not encrypted", JSON.stringify({ kty: "RSA" })],
	])("removes a key that is %s", async (_case, privateKey) => {
		const { run, deletes } = setup({ keys: [{ id: "corrupt", privateKey }] });

		await run();
		expect(deletes).toEqual([["corrupt"]]);
	});

	test("stops and deletes nothing when the database never answers", async () => {
		const { run, deletes } = setup({
			signingKeys: () => new Promise(() => {}),
			timeoutMs: 1,
		});

		await expect(run()).rejects.toThrow("did not answer");
		expect(deletes).toEqual([]);
	});

	test.each([
		["NODE_ENV is production", { env: { NODE_ENV: "production" } }],
		["NODE_ENV is not set", { env: { NODE_ENV: undefined } }],
		[
			"BETTER_AUTH_SECRET is not set",
			{ env: { BETTER_AUTH_SECRET: undefined } },
		],
		["NEON_BRANCH_ID is not set", { env: { NEON_BRANCH_ID: undefined } }],
		["NEON_PROJECT_ID is not set", { env: { NEON_PROJECT_ID: undefined } }],
		[
			"SUPERSET_WORKSPACE_NAME is not set",
			{ env: { SUPERSET_WORKSPACE_NAME: undefined } },
		],
		["the branch is another workspace's", { branch: { name: "other" } }],
		[
			"the database is on another branch",
			{ connectedBranchId: "br-production" },
		],
		["the database is not on Neon", { connectedBranchId: null }],
		["the branch is the default", { branch: { default: true } }],
		["the branch is protected", { branch: { protected: true } }],
		["the branch is a root", { branch: { parent_id: null } }],
		["Neon does not report default", { branch: { default: undefined } }],
		["Neon does not report protected", { branch: { protected: undefined } }],
	])("refuses and deletes nothing when %s", async (_case, options) => {
		const { run, deletes } = setup(options);

		await expect(run()).rejects.toThrow();
		expect(deletes).toEqual([]);
	});
});
