import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import * as net from "node:net";
import * as os from "node:os";
import * as path from "node:path";
import {
	cleanupSocketPath,
	prepareSocketPath,
	resolveDaemonSocketPath,
	secureSocketPath,
} from "./socket-path.ts";

const WINDOWS_PIPE_PREFIX = "\\\\.\\pipe\\";

describe("resolveDaemonSocketPath — win32", () => {
	const dir = path.join(os.tmpdir(), "ignored");

	test("produces a named pipe named from the key", () => {
		const socketPath = resolveDaemonSocketPath(dir, "org-123", "win32");
		expect(socketPath.startsWith(`${WINDOWS_PIPE_PREFIX}superset-ptyd-`)).toBe(
			true,
		);
		// Readable slug first, digest after; only legal pipe-name characters.
		expect(
			socketPath.startsWith(`${WINDOWS_PIPE_PREFIX}superset-ptyd-org-123-`),
		).toBe(true);
		expect(socketPath.slice(WINDOWS_PIPE_PREFIX.length)).toMatch(
			/^[A-Za-z0-9._-]+$/,
		);
	});

	test("sanitizes keys that carry filesystem separators", () => {
		const key = String.raw`0d6f6b1e:C:\Users\dev\.paradev/state`;
		const name = resolveDaemonSocketPath(dir, key, "win32").slice(
			WINDOWS_PIPE_PREFIX.length,
		);
		expect(name).toMatch(/^[A-Za-z0-9._-]+$/);
		expect(name).not.toContain(":");
		expect(name).not.toContain("/");
		expect(name).toContain("0d6f6b1e");
	});

	test("is deterministic for the same key and ignores the directory", () => {
		const key = "org-123:/Users/dev/.paradev";
		const first = resolveDaemonSocketPath(dir, key, "win32");
		expect(resolveDaemonSocketPath(dir, key, "win32")).toBe(first);
		expect(resolveDaemonSocketPath(os.homedir(), key, "win32")).toBe(first);
		// Sanitizing can collapse distinct keys onto one slug, so the digest has
		// to keep two daemon instances apart.
		expect(resolveDaemonSocketPath(dir, "org-a:home", "win32")).not.toBe(
			resolveDaemonSocketPath(dir, "org-b:home", "win32"),
		);
	});

	test("caps the name length for very long keys", () => {
		const socketPath = resolveDaemonSocketPath(dir, "x".repeat(4096), "win32");
		expect(socketPath.length).toBeLessThanOrEqual(200);
		expect(socketPath.startsWith(`${WINDOWS_PIPE_PREFIX}superset-ptyd-`)).toBe(
			true,
		);
		expect(socketPath.slice(WINDOWS_PIPE_PREFIX.length)).toMatch(
			/^[A-Za-z0-9._-]+$/,
		);
	});
});

describe("resolveDaemonSocketPath — unix", () => {
	test("keeps the socket file name in the given directory", () => {
		expect(resolveDaemonSocketPath("/run/superset", "org-123", "linux")).toBe(
			path.join("/run/superset", "ptyd.sock"),
		);
		expect(resolveDaemonSocketPath("/tmp", "org-123", "darwin")).toBe(
			path.join("/tmp", "ptyd.sock"),
		);
	});

	test("accepts the hashed file name the supervisor needs for sun_path", () => {
		expect(
			resolveDaemonSocketPath(
				"/tmp",
				"org-123",
				"darwin",
				"superset-ptyd-abc123.sock",
			),
		).toBe(path.join("/tmp", "superset-ptyd-abc123.sock"));
	});
});

describe("socket path helpers", () => {
	test("win32 helpers never touch the filesystem", () => {
		const root = mkdtempSync(path.join(os.tmpdir(), "superset-socket-path-"));
		try {
			const stalePath = path.join(root, "ptyd.sock");
			writeFileSync(stalePath, "");
			const uncreatedPath = path.join(root, "nested", "ptyd.sock");

			expect(() => prepareSocketPath(stalePath, "win32")).not.toThrow();
			expect(() => prepareSocketPath(uncreatedPath, "win32")).not.toThrow();
			expect(() => secureSocketPath(stalePath, "win32")).not.toThrow();
			expect(() => cleanupSocketPath(stalePath, "win32")).not.toThrow();

			// Unix prepare would have unlinked the stale file and created the
			// missing directory; a pipe path is not a file at all.
			expect(existsSync(stalePath)).toBe(true);
			expect(existsSync(path.dirname(uncreatedPath))).toBe(false);
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	});

	test("unix prepare creates the directory and removes a stale socket", () => {
		const root = mkdtempSync(path.join(os.tmpdir(), "superset-socket-path-"));
		try {
			const socketPath = path.join(root, "nested", "ptyd.sock");
			prepareSocketPath(socketPath, "linux");
			expect(existsSync(path.dirname(socketPath))).toBe(true);

			writeFileSync(socketPath, "");
			prepareSocketPath(socketPath, "linux");
			expect(existsSync(socketPath)).toBe(false);
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	});

	test("unix secure and cleanup act on the socket file", () => {
		const root = mkdtempSync(path.join(os.tmpdir(), "superset-socket-path-"));
		try {
			const socketPath = path.join(root, "ptyd.sock");
			writeFileSync(socketPath, "");
			expect(() => secureSocketPath(socketPath, "linux")).not.toThrow();
			cleanupSocketPath(socketPath, "linux");
			expect(existsSync(socketPath)).toBe(false);
			// Already gone: teardown must stay quiet.
			expect(() => cleanupSocketPath(socketPath, "linux")).not.toThrow();
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	});
});

describe("real named pipe transport", () => {
	test.skipIf(process.platform !== "win32")(
		"the daemon socket path accepts a client connection",
		async () => {
			const key = `pipe-round-trip-${process.pid}-${Date.now()}`;
			const socketPath = resolveDaemonSocketPath(
				path.join(os.tmpdir(), "ignored"),
				key,
				"win32",
			);
			prepareSocketPath(socketPath, "win32");
			const server = net.createServer((socket) => {
				socket.on("data", (chunk) => socket.write(chunk));
			});
			await new Promise<void>((resolve, reject) => {
				server.once("error", reject);
				server.listen(socketPath, () => resolve());
			});
			try {
				const client = net.createConnection({ path: socketPath });
				try {
					await new Promise<void>((resolve, reject) => {
						client.once("error", reject);
						client.once("connect", () => resolve());
					});
					const echoed = new Promise<string>((resolve) =>
						client.once("data", (chunk) => resolve(chunk.toString())),
					);
					client.write("ping");
					expect(await echoed).toBe("ping");
				} finally {
					client.destroy();
				}
			} finally {
				await new Promise<void>((resolve) => server.close(() => resolve()));
				cleanupSocketPath(socketPath, "win32");
			}
		},
	);
});
