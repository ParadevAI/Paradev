import {
	createCipheriv,
	createDecipheriv,
	randomBytes,
	scryptSync,
} from "node:crypto";
import { readFileSync } from "node:fs";
import { getMachineId } from "./host-info";
import { SANDBOX_PATHS } from "./sandbox/contract";

const ALGORITHM = "aes-256-gcm";
const KEY_LENGTH = 32;
const SALT_LENGTH = 16;
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

/** Where a cloud box keeps its identity; tests point it at a file of their own. */
export const tokenKeySource: { sandboxConf: string } = {
	sandboxConf: SANDBOX_PATHS.conf,
};

/** Read from the file, not the env: the dev desktop on a box starts with the workspace id unset. */
function boxWorkspaceId(): string | undefined {
	try {
		return readFileSync(tokenKeySource.sandboxConf, "utf8").match(
			/^SUPERSET_SANDBOX_WORKSPACE_ID='([^']+)'$/m,
		)?.[1];
	} catch {
		return undefined;
	}
}

/**
 * The secrets a token key is derived from, the one to encrypt with first.
 * A cloud box's machine-id changes with its image, so there the key comes from
 * its workspace id; the machine-id stays second for tokens written before.
 */
export function tokenKeyMaterials(
	workspaceId: string | undefined = boxWorkspaceId(),
	machineId: () => string = getMachineId,
): string[] {
	return workspaceId
		? [`cloud-workspace:${workspaceId}`, machineId()]
		: [machineId()];
}

/** Two files' worth: a cloud box can try two materials for each file. */
const MAX_DERIVED_KEYS = 4;
const derivedKeys = new Map<string, Buffer>();

function deriveKey(material: string, salt: Buffer): Buffer {
	const cacheKey = `${salt.toString("hex")}:${material}`;
	const cached = derivedKeys.get(cacheKey);
	if (cached) return cached;

	const key = scryptSync(material, salt, KEY_LENGTH);
	derivedKeys.set(cacheKey, key);
	if (derivedKeys.size > MAX_DERIVED_KEYS) {
		const oldest = derivedKeys.keys().next().value;
		if (oldest !== undefined) derivedKeys.delete(oldest);
	}
	return key;
}

/**
 * Encrypts a string using AES-256-GCM with a machine-derived key (a cloud
 * box's workspace id, see `tokenKeyMaterials`).
 * Returns: salt (16) + iv (12) + authTag (16) + ciphertext
 *
 * The key never leaves the machine it was derived on, so this must run on
 * the same machine (or sandbox) that will later call `decrypt` — never
 * encrypt somewhere and copy the ciphertext elsewhere.
 */
export function encrypt(
	plaintext: string,
	materials: string[] = tokenKeyMaterials(),
): Buffer {
	const salt = randomBytes(SALT_LENGTH);
	const key = deriveKey(materials[0] ?? getMachineId(), salt);
	const iv = randomBytes(IV_LENGTH);

	const cipher = createCipheriv(ALGORITHM, key, iv);
	const encrypted = Buffer.concat([
		cipher.update(plaintext, "utf8"),
		cipher.final(),
	]);
	const authTag = cipher.getAuthTag();

	return Buffer.concat([salt, iv, authTag, encrypted]);
}

const MIN_ENCRYPTED_LENGTH = SALT_LENGTH + IV_LENGTH + AUTH_TAG_LENGTH + 1;

/** `staleKey`: it opened only with an older key, so it should be written again. */
export function decryptWithKeyInfo(
	data: Buffer,
	materials: string[] = tokenKeyMaterials(),
): { plaintext: string; staleKey: boolean } {
	if (data.length < MIN_ENCRYPTED_LENGTH) {
		throw new Error("Encrypted data too short");
	}

	const salt = data.subarray(0, SALT_LENGTH);
	const iv = data.subarray(SALT_LENGTH, SALT_LENGTH + IV_LENGTH);
	const authTag = data.subarray(
		SALT_LENGTH + IV_LENGTH,
		SALT_LENGTH + IV_LENGTH + AUTH_TAG_LENGTH,
	);
	const ciphertext = data.subarray(SALT_LENGTH + IV_LENGTH + AUTH_TAG_LENGTH);

	let failure: unknown = new Error("No key to decrypt with");
	for (const [index, material] of materials.entries()) {
		try {
			const decipher = createDecipheriv(
				ALGORITHM,
				deriveKey(material, salt),
				iv,
			);
			decipher.setAuthTag(authTag);
			const plaintext = Buffer.concat([
				decipher.update(ciphertext),
				decipher.final(),
			]).toString("utf8");
			return { plaintext, staleKey: index > 0 };
		} catch (error) {
			failure = error;
		}
	}
	throw failure;
}

/**
 * Decrypts data encrypted with the encrypt function.
 */
export function decrypt(data: Buffer): string {
	return decryptWithKeyInfo(data).plaintext;
}
