import { decryptOptional } from "../../router/plugins/crypto";

/**
 * When the user last granted a connection. It is in `config`, which only a connect or a reconnect
 * writes: a token refresh and a rename also move `updatedAt`. Every value of `config` is encrypted.
 */
export const GRANTED_AT = "granted_at";

export function parseGrantedAt(
	value: string | null | undefined,
): number | null {
	return Number(value) || null;
}

export async function storedGrantedAt(
	config: Record<string, string | null> | null,
): Promise<number | null> {
	try {
		return parseGrantedAt(await decryptOptional(config?.[GRANTED_AT]));
	} catch {
		return null;
	}
}
