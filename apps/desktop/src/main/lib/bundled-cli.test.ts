import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import {
	chmodSync,
	cpSync,
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	statSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
	BUNDLED_CLI_SHIM_MARKER,
	buildBundledCliShim,
	buildBundledPdevShim,
	getBundledCliBinaryName,
	getBundledCliShimName,
	installBundledCliShim,
	installBundledPdevShim,
	resolveBundledPdevPath,
} from "./bundled-cli";

describe.skipIf(process.platform === "win32")("AppImage launchers", () => {
	let home: string;
	let binDir: string;
	let mount: string;
	let bundledCliPath: string;
	let bundledPdevPath: string;

	beforeEach(() => {
		home = mkdtempSync(path.join(tmpdir(), "paradev's appimage-"));
		binDir = path.join(home, "bin");
		mount = path.join(home, ".mount_Parade123");
		bundledCliPath = path.join(mount, "superset");
		bundledPdevPath = path.join(mount, "pdev", "pdev");
		mkdirSync(path.join(mount, "pdev", "pdev-runtime"), { recursive: true });
		writeFileSync(bundledCliPath, '#!/bin/sh\nprintf "%s\\n" "$@"\n', {
			mode: 0o755,
		});
		writeFileSync(
			bundledPdevPath,
			'#!/bin/sh\ncat "$(dirname "$0")/pdev-runtime/version"\n',
			{
				mode: 0o755,
			},
		);
		writePdevRelease("v1");
	});

	afterEach(() => {
		rmSync(home, { recursive: true, force: true });
	});

	function installCli(source = bundledCliPath) {
		return installBundledCliShim({
			binDir,
			bundledCliPath: source,
			platform: "linux",
			isAppImage: true,
		});
	}

	function run(command: string, ...args: string[]) {
		return execFileSync(path.join(binDir, command), args, { encoding: "utf8" });
	}

	function installedDir(tool: string) {
		return path.join(binDir, ".appimage", tool, "current");
	}

	function writePdevRelease(version: string) {
		writeFileSync(path.join(mount, "pdev", "pdev-runtime", "version"), version);
		writeFileSync(
			path.join(mount, "pdev", ".bundled-from"),
			`pdev-${version} sha256:${version}`,
		);
	}

	function installPdev(source = bundledPdevPath) {
		return installBundledPdevShim({
			binDir,
			bundledPdevPath: source,
			platform: "linux",
			isAppImage: true,
		});
	}

	it("runs provider auth, the paradev alias and pdev's runtime after unmount", async () => {
		mkdirSync(binDir);
		writeFileSync(
			path.join(binDir, "superset"),
			buildBundledCliShim(bundledCliPath, "linux"),
		);
		await installCli();
		await installPdev();
		rmSync(mount, { recursive: true });

		expect(run("superset", "auth", "token")).toBe("auth\ntoken\n");
		expect(run("paradev", "--version", "two words")).toBe(
			"--version\ntwo words\n",
		);
		expect(run("pdev")).toBe("v1");
	});

	it("reports unavailable tools to scripts and repairs them on relaunch", async () => {
		await installCli();
		await installPdev();
		rmSync(path.join(installedDir("superset"), "superset"));
		rmSync(path.join(installedDir("pdev"), "pdev-runtime"), {
			recursive: true,
		});

		for (const command of ["superset", "paradev", "pdev"]) {
			const result = spawnSync(path.join(binDir, command), ["--version"], {
				encoding: "utf8",
			});
			expect(result.status).toBe(69);
			expect(result.stdout).toBe("");
			expect(result.stderr).toContain(command);
			expect(result.stderr).toContain("Restart Paradev");
		}

		await installCli();
		await installPdev();
		rmSync(mount, { recursive: true });
		expect(run("superset", "auth", "token")).toBe("auth\ntoken\n");
		expect(run("pdev")).toBe("v1");
	});

	it("reuses the same CLI across remounts and refreshes it on update", async () => {
		await installCli();
		const installed = path.join(installedDir("superset"), "superset");
		const first = realpathSync(installed);
		const nextMount = path.join(home, ".mount_Parade456");
		renameSync(mount, nextMount);
		const source = path.join(nextMount, "superset");
		await installCli(source);
		expect(realpathSync(installed)).toBe(first);

		writeFileSync(source, "#!/bin/sh\necho updated\n");
		await installCli(source);
		rmSync(nextMount, { recursive: true });
		expect(run("superset")).toBe("updated\n");
		expect(run("paradev")).toBe("updated\n");
	});

	it("keeps the current CLI when the next package has an invalid executable", async () => {
		await installCli();
		await expect(installCli(mount)).rejects.toThrow();
		rmSync(mount, { recursive: true });
		expect(run("superset", "auth", "token")).toBe("auth\ntoken\n");
	});

	it("switches the entire pdev release and keeps the previous runtime for running agents", async () => {
		await installPdev();
		const previous = realpathSync(installedDir("pdev"));
		utimesSync(previous, 1, 1);
		writePdevRelease("v2");
		await installPdev();
		rmSync(mount, { recursive: true });
		expect(run("pdev")).toBe("v2");
		expect(
			execFileSync(path.join(previous, "pdev"), { encoding: "utf8" }),
		).toBe("v1");
	});

	it("reactivates the original pdev paths when switching between releases", async () => {
		await installPdev();
		const first = realpathSync(installedDir("pdev"));
		utimesSync(first, 1, 1);
		writePdevRelease("v2");
		await installPdev();
		const second = realpathSync(installedDir("pdev"));
		utimesSync(second, 1, 1);

		writePdevRelease("v1");
		await installPdev();
		expect(realpathSync(installedDir("pdev"))).toBe(first);
		expect(run("pdev")).toBe("v1");
		writePdevRelease("v2");
		await installPdev();
		rmSync(mount, { recursive: true });
		expect(realpathSync(installedDir("pdev"))).toBe(second);
		expect(run("pdev")).toBe("v2");
		expect(execFileSync(path.join(first, "pdev"), { encoding: "utf8" })).toBe(
			"v1",
		);
	});

	it("rebuilds a damaged retained pdev release before rolling back", async () => {
		await installPdev();
		const first = realpathSync(installedDir("pdev"));
		writePdevRelease("v2");
		await installPdev();
		const second = realpathSync(installedDir("pdev"));
		writeFileSync(path.join(first, "pdev-runtime", "version"), "xx");
		utimesSync(second, 1, 1);

		writePdevRelease("v1");
		await installPdev();
		rmSync(mount, { recursive: true });
		expect(realpathSync(installedDir("pdev"))).not.toBe(first);
		expect(run("pdev")).toBe("v1");
		expect(execFileSync(path.join(second, "pdev"), { encoding: "utf8" })).toBe(
			"v2",
		);
	});

	it("retains both releases when two desktop profiles update pdev together", async () => {
		await installPdev();
		writePdevRelease("v2");
		const second = path.join(home, "other-release");
		cpSync(path.dirname(bundledPdevPath), second, { recursive: true });
		writePdevRelease("v3");

		await Promise.all([installPdev(), installPdev(path.join(second, "pdev"))]);
		const current = installedDir("pdev");
		const previous = readFileSync(path.join(current, ".previous"), "utf8");
		const retained = path.join(path.dirname(current), previous, "pdev");
		expect(
			[run("pdev"), execFileSync(retained, { encoding: "utf8" })].sort(),
		).toEqual(["v2", "v3"]);
	});

	it("keeps the previous pdev release across repairs until the next update", async () => {
		await installPdev();
		const v1 = realpathSync(installedDir("pdev"));
		utimesSync(v1, 1, 1);
		writePdevRelease("v2");
		await installPdev();

		const damaged = realpathSync(installedDir("pdev"));
		rmSync(path.join(damaged, "pdev"));
		utimesSync(damaged, 1, 1);
		await installPdev();
		const repaired = realpathSync(installedDir("pdev"));
		expect(run("pdev")).toBe("v2");
		expect(execFileSync(path.join(v1, "pdev"), { encoding: "utf8" })).toBe(
			"v1",
		);
		expect(existsSync(damaged)).toBe(false);

		utimesSync(repaired, 1, 1);
		writePdevRelease("v3");
		await installPdev();
		rmSync(mount, { recursive: true });
		expect(run("pdev")).toBe("v3");
		expect(
			execFileSync(path.join(repaired, "pdev"), { encoding: "utf8" }),
		).toBe("v2");
		expect(existsSync(v1)).toBe(false);
	});

	it("reinstalls a pdev bundle with missing runtime files", async () => {
		await installPdev();
		rmSync(path.join(installedDir("pdev"), "pdev-runtime", "version"));
		await installPdev();
		rmSync(mount, { recursive: true });
		expect(run("pdev")).toBe("v1");
	});

	it("prunes abandoned copies on reuse but leaves recent nested writes alone", async () => {
		const staging = path.join(
			path.dirname(installedDir("pdev")),
			"build-abc123",
		);
		const runtime = path.join(staging, "pdev-runtime");
		mkdirSync(runtime, { recursive: true });
		const asset = path.join(runtime, "asset");
		writeFileSync(asset, "copying");
		utimesSync(staging, 1, 1);
		utimesSync(runtime, 1, 1);
		await installPdev();
		expect(existsSync(asset)).toBe(true);

		const active = realpathSync(installedDir("pdev"));
		utimesSync(asset, 1, 1);
		await installPdev();
		expect(realpathSync(installedDir("pdev"))).toBe(active);
		expect(existsSync(staging)).toBe(false);
	});

	it("clears old abandoned copies before staging an update, even if the copy fails", async () => {
		await installPdev();
		const stale = path.join(path.dirname(installedDir("pdev")), "build-old001");
		mkdirSync(stale);
		utimesSync(stale, 1, 1);
		writePdevRelease("v2");
		symlinkSync("missing", path.join(mount, "pdev", "broken-asset"));
		await expect(installPdev()).rejects.toThrow();
		expect(existsSync(stale)).toBe(false);
		expect(run("pdev")).toBe("v1");
	});

	it("leaves a working pdev launcher in place on a source access error", async () => {
		await installPdev();
		rmSync(bundledPdevPath);
		symlinkSync("pdev", bundledPdevPath);
		await expect(installPdev()).rejects.toThrow();
		expect(run("pdev")).toBe("v1");
	});

	it("keeps the last complete runtime if a pdev asset cannot be copied", async () => {
		await installPdev();
		symlinkSync("missing", path.join(mount, "pdev", "broken-asset"));
		await expect(installPdev()).rejects.toThrow();
		rmSync(mount, { recursive: true });
		expect(run("pdev")).toBe("v1");
	});

	it("uses the original binary directly on a regular Linux install", async () => {
		await installBundledCliShim({
			binDir,
			bundledCliPath,
			platform: "linux",
			isAppImage: false,
		});
		expect(readFileSync(path.join(binDir, "superset"), "utf8")).toBe(
			buildBundledCliShim(bundledCliPath, "linux"),
		);
		expect(existsSync(path.join(binDir, ".appimage"))).toBe(false);
	});

	it("leaves custom launchers and dangling symlinks untouched", async () => {
		mkdirSync(binDir);
		writeFileSync(path.join(binDir, "paradev"), "custom");
		symlinkSync("missing", path.join(binDir, "superset"));
		expect(await installCli()).toBe("skipped");
		expect(lstatSync(path.join(binDir, "superset")).isSymbolicLink()).toBe(
			true,
		);
		expect(readFileSync(path.join(binDir, "paradev"), "utf8")).toBe("custom");
		expect(existsSync(path.join(binDir, ".appimage"))).toBe(false);
	});
});

describe("bundled CLI", () => {
	let tempDir: string;
	let binDir: string;
	let bundledCliPath: string;

	beforeEach(() => {
		tempDir = mkdtempSync(path.join(tmpdir(), "superset-bundled-cli-"));
		binDir = path.join(tempDir, "bin");
		bundledCliPath = path.join(tempDir, "resources", "bin", "superset");
		mkdirSync(path.dirname(bundledCliPath), { recursive: true });
		writeFileSync(bundledCliPath, "#!/bin/sh\n", { mode: 0o755 });
	});

	afterEach(() => {
		rmSync(tempDir, { recursive: true, force: true });
	});

	it("uses the platform-specific binary and shim names", () => {
		expect(getBundledCliBinaryName("darwin")).toBe("superset");
		expect(getBundledCliShimName("darwin")).toBe("superset");
		expect(getBundledCliBinaryName("win32")).toBe("superset.exe");
		expect(getBundledCliShimName("win32")).toBe("superset.cmd");
	});

	it("builds a POSIX shim that execs the bundled binary safely", () => {
		const cliPath =
			"/Applications/Superset Test.app/Contents/Resources/bin/super'set";
		const shim = buildBundledCliShim(cliPath, "darwin");

		expect(shim).toContain(BUNDLED_CLI_SHIM_MARKER);
		expect(shim).toContain(
			`exec '/Applications/Superset Test.app/Contents/Resources/bin/super'"'"'set' "$@"`,
		);
	});

	it("installs an executable managed shim into the terminal bin directory", async () => {
		const status = await installBundledCliShim({
			binDir,
			bundledCliPath,
			platform: "darwin",
		});
		const shimPath = path.join(binDir, "superset");

		expect(status).toBe("installed");
		expect(existsSync(shimPath)).toBe(true);
		expect(readFileSync(shimPath, "utf-8")).toContain(BUNDLED_CLI_SHIM_MARKER);
		expect(statSync(shimPath).mode & 0o111).not.toBe(0);
		expect(readFileSync(path.join(binDir, "paradev"), "utf-8")).toBe(
			readFileSync(shimPath, "utf-8"),
		);
	});

	it("updates an existing managed shim", async () => {
		const shimPath = path.join(binDir, "superset");
		mkdirSync(binDir, { recursive: true });
		writeFileSync(shimPath, `${BUNDLED_CLI_SHIM_MARKER}\nold\n`, {
			mode: 0o755,
		});

		const status = await installBundledCliShim({
			binDir,
			bundledCliPath,
			platform: "darwin",
		});

		expect(status).toBe("installed");
		expect(readFileSync(shimPath, "utf-8")).toContain(bundledCliPath);
	});

	it("does not overwrite an unmanaged superset executable", async () => {
		const shimPath = path.join(binDir, "superset");
		mkdirSync(binDir, { recursive: true });
		writeFileSync(shimPath, "#!/bin/sh\necho custom\n", { mode: 0o755 });
		chmodSync(shimPath, 0o755);

		const status = await installBundledCliShim({
			binDir,
			bundledCliPath,
			platform: "darwin",
		});

		expect(status).toBe("skipped");
		expect(readFileSync(shimPath, "utf-8")).toBe("#!/bin/sh\necho custom\n");
	});

	it("returns missing when the bundled binary is unavailable", async () => {
		const status = await installBundledCliShim({
			binDir,
			bundledCliPath: path.join(tempDir, "missing", "superset"),
			platform: "darwin",
		});

		expect(status).toBe("missing");
	});
});

describe("bundled pdev", () => {
	let tempDir: string;
	let binDir: string;
	let bundledPdevPath: string;

	beforeEach(() => {
		tempDir = mkdtempSync(path.join(tmpdir(), "superset-bundled-pdev-"));
		binDir = path.join(tempDir, "bin");
		bundledPdevPath = path.join(tempDir, "resources", "bin", "pdev", "pdev");
		mkdirSync(path.dirname(bundledPdevPath), { recursive: true });
		writeFileSync(bundledPdevPath, "#!/bin/sh\n", { mode: 0o755 });
	});

	afterEach(() => {
		rmSync(tempDir, { recursive: true, force: true });
	});

	it("execs the bundled pdev without setting its environment", () => {
		const shim = buildBundledPdevShim(bundledPdevPath, "darwin");

		expect(shim).toContain(BUNDLED_CLI_SHIM_MARKER);
		expect(shim).toContain(`exec '${bundledPdevPath}' "$@"`);
		expect(shim).not.toContain("export ");
	});

	it("installs a managed pdev shim next to the superset shim", async () => {
		const status = await installBundledPdevShim({
			binDir,
			bundledPdevPath,
			platform: "darwin",
		});
		const shimPath = path.join(binDir, "pdev");

		expect(status).toBe("installed");
		expect(readFileSync(shimPath, "utf-8")).toContain(
			`exec '${bundledPdevPath}' "$@"`,
		);
		expect(statSync(shimPath).mode & 0o111).not.toBe(0);
	});

	it("does not overwrite a pdev the user installed", async () => {
		const shimPath = path.join(binDir, "pdev");
		mkdirSync(binDir, { recursive: true });
		writeFileSync(shimPath, "#!/bin/sh\necho mine\n", { mode: 0o755 });

		const status = await installBundledPdevShim({
			binDir,
			bundledPdevPath,
			platform: "darwin",
		});

		expect(status).toBe("skipped");
		expect(readFileSync(shimPath, "utf-8")).toBe("#!/bin/sh\necho mine\n");
	});

	it("installs nothing when pdev is not bundled", async () => {
		const status = await installBundledPdevShim({
			binDir,
			bundledPdevPath: path.join(tempDir, "missing", "pdev"),
			platform: "darwin",
		});

		expect(status).toBe("missing");
		expect(existsSync(path.join(binDir, "pdev"))).toBe(false);
	});

	it("removes its own shim once pdev is no longer bundled", async () => {
		const shimPath = path.join(binDir, "pdev");
		await installBundledPdevShim({
			binDir,
			bundledPdevPath,
			platform: "darwin",
		});

		const status = await installBundledPdevShim({
			binDir,
			bundledPdevPath: path.join(tempDir, "missing", "pdev"),
			platform: "darwin",
		});

		expect(status).toBe("missing");
		expect(existsSync(shimPath)).toBe(false);
	});

	it("keeps a user's pdev when pdev is not bundled", async () => {
		const shimPath = path.join(binDir, "pdev");
		mkdirSync(binDir, { recursive: true });
		writeFileSync(shimPath, "#!/bin/sh\necho mine\n", { mode: 0o755 });

		await installBundledPdevShim({
			binDir,
			bundledPdevPath: path.join(tempDir, "missing", "pdev"),
			platform: "darwin",
		});

		expect(readFileSync(shimPath, "utf-8")).toBe("#!/bin/sh\necho mine\n");
	});

	it("is never bundled on Windows", () => {
		expect(resolveBundledPdevPath("win32")).toBeNull();
	});
});
