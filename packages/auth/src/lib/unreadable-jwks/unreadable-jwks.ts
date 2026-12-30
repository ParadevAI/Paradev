import { type SecretConfig, symmetricDecrypt } from "better-auth/crypto";
import { z } from "zod";

export const neonBranchSchema = z.object({
	id: z.string(),
	name: z.string(),
	default: z.boolean(),
	protected: z.boolean(),
	parent_id: z.string().nullish(),
});

export type NeonBranch = z.infer<typeof neonBranchSchema>;

export function assertWorkspaceBranch(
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

export async function unreadableJwkIds(
	keys: { id: string; privateKey: string }[],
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
