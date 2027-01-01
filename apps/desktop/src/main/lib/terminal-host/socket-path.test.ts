import { expect, test } from "bun:test";
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
} from "node:fs";
import { userInfo } from "node:os";
import { join } from "node:path";
import { terminalHostSocketPath } from "./socket-path";

test.skipIf(process.platform === "win32")("preserves existing short socket paths", () => {
	expect(terminalHostSocketPath("/tmp/paradev")).toBe(
		"/tmp/paradev/terminal-host.sock",
	);
});

test.skipIf(process.platform === "win32")("long worktree homes get isolated sockets within Darwin's limit", () => {
	const home = `/Users/developer/worktrees/${"long-branch".repeat(12)}`;
	const socket = terminalHostSocketPath(home);
	expect(Buffer.byteLength(socket)).toBeLessThan(104);
	expect(terminalHostSocketPath(join(home, "other"))).not.toBe(socket);
	expect(terminalHostSocketPath(`${home}/`)).toBe(socket);
});

test.skipIf(process.platform === "win32")("bounds socket paths even when TMPDIR is too long", () => {
	expect(
		Buffer.byteLength(
			terminalHostSocketPath(`/${"h".repeat(120)}`, `/tmp/${"t".repeat(100)}`),
		),
	).toBeLessThan(104);
});
test.skipIf(process.platform === "win32")("rejects a preexisting symlink or shared socket directory", () => {
	const root = mkdtempSync("/tmp/socket-security-");
	const directory = join(root, `paradev-terminal-${userInfo().uid}`);
	try {
		symlinkSync(root, directory);
		expect(() => terminalHostSocketPath(`/${"h".repeat(120)}`, root)).toThrow(
			"not private",
		);
		rmSync(directory);
		mkdirSync(directory, { mode: 0o700 });
		chmodSync(directory, 0o777);
		expect(() => terminalHostSocketPath(`/${"h".repeat(120)}`, root)).toThrow(
			"not private",
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("win32 uses a named pipe scoped to the home", () => {
	const socket = terminalHostSocketPath("C:\\dev\\paradev", "C:\\tmp", "win32");
	expect(socket.startsWith("\\\\.\\pipe\\paradev-terminal-")).toBe(true);
	expect(terminalHostSocketPath("C:\\dev\\paradev\\", "C:\\tmp", "win32")).toBe(
		socket,
	);
	expect(terminalHostSocketPath("C:\\dev\\other", "C:\\tmp", "win32")).not.toBe(
		socket,
	);
});
