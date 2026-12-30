import { type SecretConfig, symmetricDecrypt } from "better-auth/crypto";

export interface NeonBranch {
	id: string;
	default: boolean;
	protected: boolean;
	parent_id?: string | null;
}

export function assertWorkspaceBranch(
	connectedBranchId: string | null,
	branch: NeonBranch,
): void {
	if (connectedBranchId !== branch.id) {
		throw new Error(
			`DATABASE_URL is on Neon branch ${connectedBranchId ?? "(none)"}, not on this workspace's ${branch.id}`,
		);
	}
	if (
		branch.default !== false ||
		branch.protected !== false ||
		!branch.parent_id
	) {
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
