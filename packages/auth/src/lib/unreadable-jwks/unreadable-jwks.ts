import { type SecretConfig, symmetricDecrypt } from "better-auth/crypto";
import { z } from "zod";

const neonBranchSchema = z.object({
	id: z.string(),
	name: z.string(),
	default: z.boolean(),
	protected: z.boolean(),
	parent_id: z.string().nullish(),
});

const TIMEOUT_MS = 30_000;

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
		BETTER_AUTH_SECRET?: string;
		NEON_BRANCH_ID?: string;
		NEON_PROJECT_ID?: string;
		SUPERSET_WORKSPACE_NAME?: string;
	};
	fetchNeonBranch: (branchId: string, projectId: string) => Promise<unknown>;
	database: SigningKeyDatabase;
	secret: string | SecretConfig;
	timeoutMs?: number;
}

interface DropUnreadableJwksResult {
	branch: NeonBranch;
	removed: number;
	total: number;
}

export async function dropUnreadableJwks({
	timeoutMs = TIMEOUT_MS,
	...input
}: DropUnreadableJwksInput): Promise<DropUnreadableJwksResult> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(
			() => reject(new Error(`Neon did not answer in ${timeoutMs} ms`)),
			timeoutMs,
		);
	});
	try {
		return await Promise.race([checkAndDrop(input), timeout]);
	} finally {
		clearTimeout(timer);
	}
}

async function checkAndDrop({
	env,
	fetchNeonBranch,
	database,
	secret,
}: Omit<
	DropUnreadableJwksInput,
	"timeoutMs"
>): Promise<DropUnreadableJwksResult> {
	if (env.NODE_ENV !== "development") {
		throw new Error(
			"drop-unreadable-jwks is local-dev only; run with NODE_ENV=development",
		);
	}
	// Better Auth falls back to a public default secret, which no key matches.
	if (!env.BETTER_AUTH_SECRET) {
		throw new Error("BETTER_AUTH_SECRET is required");
	}
	if (
		!env.NEON_BRANCH_ID ||
		!env.NEON_PROJECT_ID ||
		!env.SUPERSET_WORKSPACE_NAME
	) {
		throw new Error(
			"NEON_BRANCH_ID, NEON_PROJECT_ID and SUPERSET_WORKSPACE_NAME are required",
		);
	}

	const branch = neonBranchSchema.parse(
		await fetchNeonBranch(env.NEON_BRANCH_ID, env.NEON_PROJECT_ID),
	);
	assertWorkspaceBranch(
		await database.connectedBranchId(),
		branch,
		env.SUPERSET_WORKSPACE_NAME,
	);

	const keys = await database.signingKeys();
	const ids = await unreadableJwkIds(keys, secret);
	if (ids.length > 0) await database.deleteSigningKeys(ids);
	return { branch, removed: ids.length, total: keys.length };
}

function assertWorkspaceBranch(
	connectedBranchId: string | null,
	branch: NeonBranch,
	workspaceName: string,
): void {
	if (connectedBranchId !== branch.id) {
		throw new Error(
			`DATABASE_URL is on Neon branch ${connectedBranchId ?? "(none)"}, not on this workspace's ${branch.id}`,
		);
	}
	if (branch.name !== workspaceName) {
		throw new Error(
			`Neon branch ${branch.id} is ${branch.name}, not this workspace's ${workspaceName}`,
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
