import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { safeStorage } from "electron";
import {
	ensureSupersetHomeDirExists,
	SUPERSET_HOME_DIR,
	SUPERSET_SENSITIVE_FILE_MODE,
} from "main/lib/app-environment";

const KEY_PATH = join(SUPERSET_HOME_DIR, "jev-key.bin");

export function hasJevKey(): boolean {
	return existsSync(KEY_PATH);
}

export function readJevKey(): string | null {
	if (!existsSync(KEY_PATH)) return null;
	try {
		return safeStorage.decryptString(readFileSync(KEY_PATH));
	} catch {
		return null;
	}
}

/** The key is only ever written encrypted by the OS keychain; without one it is refused. */
export function saveJevKey(key: string): void {
	if (!safeStorage.isEncryptionAvailable()) {
		throw new Error("This system has no keychain to protect the key with");
	}
	ensureSupersetHomeDirExists();
	writeFileSync(KEY_PATH, safeStorage.encryptString(key), {
		mode: SUPERSET_SENSITIVE_FILE_MODE,
	});
}

export function clearJevKey(): void {
	rmSync(KEY_PATH, { force: true });
}
