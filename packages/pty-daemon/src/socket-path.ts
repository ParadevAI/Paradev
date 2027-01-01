import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";

/** Unix binds a socket file in `dir`; Windows binds a named pipe. */
const UNIX_SOCKET_FILE_NAME = "ptyd.sock";
const WINDOWS_PIPE_PREFIX = "\\\\.\\pipe\\";
const WINDOWS_PIPE_NAME_PREFIX = "superset-ptyd-";
/** `\\.\pipe\` plus the name is capped at 256 characters by Windows. */
const WINDOWS_PIPE_MAX_LENGTH = 200;
const KEY_DIGEST_LENGTH = 12;
const WINDOWS_SLUG_MAX_LENGTH =
	WINDOWS_PIPE_MAX_LENGTH -
	WINDOWS_PIPE_PREFIX.length -
	WINDOWS_PIPE_NAME_PREFIX.length -
	KEY_DIGEST_LENGTH -
	1;

/**
 * Where the pty-daemon listens. `key` scopes the name to one daemon instance:
 * on win32 it becomes the pipe name, on unix the caller names the socket file
 * (the supervisor hashes the org and home into it to stay under `sun_path`).
 */
export function resolveDaemonSocketPath(
	dir: string,
	key: string,
	platform: NodeJS.Platform = process.platform,
	unixFileName: string = UNIX_SOCKET_FILE_NAME,
): string {
	if (platform !== "win32") return path.join(dir, unixFileName);
	// Truncation and sanitizing can map two keys onto one slug, so the digest
	// keeps the name unique; the slug keeps it readable in `handle -a`.
	return `${WINDOWS_PIPE_PREFIX}${WINDOWS_PIPE_NAME_PREFIX}${sanitizePipeSlug(key)}-${keyDigest(key)}`;
}

/**
 * Make the path bindable. Unix removes a stale socket file left by a dead
 * daemon; a named pipe lives in the kernel's namespace and has nothing to
 * prepare or clear.
 */
export function prepareSocketPath(
	socketPath: string,
	platform: NodeJS.Platform = process.platform,
): void {
	if (platform === "win32") return;
	fs.mkdirSync(path.dirname(socketPath), { recursive: true });
	try {
		fs.unlinkSync(socketPath);
	} catch (err) {
		if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
	}
}

/** Restrict the socket file to its owner. A pipe takes no file mode. */
export function secureSocketPath(
	socketPath: string,
	platform: NodeJS.Platform = process.platform,
): void {
	if (platform === "win32") return;
	fs.chmodSync(socketPath, 0o600);
}

/** Remove the socket file on teardown. A named pipe disappears with its handle. */
export function cleanupSocketPath(
	socketPath: string,
	platform: NodeJS.Platform = process.platform,
): void {
	if (platform === "win32") return;
	try {
		fs.unlinkSync(socketPath);
	} catch {
		// Already gone, or never bound: teardown must not throw.
	}
}

function sanitizePipeSlug(key: string): string {
	return key
		.replace(/[^A-Za-z0-9._-]+/g, "_")
		.slice(0, WINDOWS_SLUG_MAX_LENGTH);
}

function keyDigest(key: string): string {
	return createHash("sha256")
		.update(key)
		.digest("hex")
		.slice(0, KEY_DIGEST_LENGTH);
}
