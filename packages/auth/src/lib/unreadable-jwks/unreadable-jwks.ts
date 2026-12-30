import { type SecretConfig, symmetricDecrypt } from "better-auth/crypto";
import { z } from "zod";

const neonBranchSchema = z.object({
	id: z.string(),
	name: z.string(),
	default: z.boolean(),
	protected: z.boolean(),
	parent_id: z.string().nullish(),
});

type NeonBranch = z.infer<typeof neonBranchSchema>;

interface SigningKey {
	id: string;
	privateKey: string;
}

export interface SigningKeyDatabase {
	connectedBranchId(): Promise<string | null>;
	signingKeys(): Promise<SigningKey[]>;
	deleteSigningKeys(ids: string[]): Promise<void>;
}

interface DropUnreadableJwksInput {
	env: {
		NODE_ENV?: string;
		NEON_BRANCH_ID?: string;
		NEON_PROJECT_ID?: string;
	};
	fetchNeonBranch: (branchId: string, projectId: string) => Promise<unknown>;
	database: SigningKeyDatabase;
	secret: string | SecretConfig;
}

export async function dropUnreadableJwks({
	env,
	fetchNeonBranch,
	database,
	secret,
}: DropUnreadableJwksInput): Promise<{
	branch: NeonBranch;
	removed: number;
	total: number;
}> {
	if (env.NODE_ENV !== "development") {
		throw new Error(
			"drop-unreadable-jwks is local-dev only; run with NODE_ENV=development",
		);
	}
	if (!env.NEON_BRANCH_ID || !env.NEON_PROJECT_ID) {
		throw new Error("NEON_BRANCH_ID and NEON_PROJECT_ID are required");
	}

	const branch = neonBranchSchema.parse(
		await fetchNeonBranch(env.NEON_BRANCH_ID, env.NEON_PROJECT_ID),
	);
	assertWorkspaceBranch(await database.connectedBranchId(), branch);

	const keys = await database.signingKeys();
	const ids = await unreadableJwkIds(keys, secret);
	if (ids.length > 0) await database.deleteSigningKeys(ids);
	return { branch, removed: ids.length, total: keys.length };
}

function assertWorkspaceBranch(
	connectedBranchId: string | null,
	branch: NeonBranch,
): void {
	if (connectedBranchId !== branch.id) {
		throw new Error(
			`DATABASE_URL is on Neon branch ${connectedBranchId ?? "(none)"}, not on this workspace's ${branch.id}`,
		);
	}
	if (branch.default || branch.protected || !branch.parent_id) {
		throw new Error(`Neon branch ${branch.id} is not a workspace branch`);
	}
}

async function unreadableJwkIds(
	keys: SigningKey[],
	secret: string | SecretConfig,
): Promise<string[]> {
	const ids: string[] = [];
	for (const { id, privateKey } of keys) {
		try {
			await symmetricDecrypt({ key: secret, data: JSON.parse(privateKey) });
		} catch {
			ids.push(id);
		}
	}
	return ids;
}
