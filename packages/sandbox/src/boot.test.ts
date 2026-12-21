import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	readlinkSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CLOUD_AGENT_LAUNCH_ENV_NAMES } from "@superset/shared/cloud-agent-launch";
import {
	BOOT_PHASE_FAMILIES,
	parseBootStamps,
} from "@superset/shared/sandbox/boot-stamps";
import {
	renderContractShell,
	SANDBOX_QUIESCE_DEADLINE_MS,
} from "@superset/shared/sandbox/contract";
import { parseMemguardAction } from "@superset/shared/sandbox/memguard-log";

const boot = readFileSync(
	join(import.meta.dir, "../bundle/rootfs/usr/local/bin/superset-boot"),
	"utf8",
);

const overlayRoot = readFileSync(
	join(import.meta.dir, "../bundle/rootfs/usr/local/bin/superset-overlay-root"),
	"utf8",
);

const quiesce = readFileSync(
	join(import.meta.dir, "../bundle/rootfs/usr/local/bin/superset-quiesce"),
	"utf8",
);

const memguard = readFileSync(
	join(import.meta.dir, "../bundle/rootfs/usr/local/bin/superset-memguard"),
	"utf8",
);

describe("superset-boot", () => {
	test("a workspace drive gets its owner at the first boot, and a drive another workspace owns stops the boot", () => {
		const start = boot.indexOf("check_workspace_drive() {");
		const block = `${boot.slice(start, boot.indexOf("\n}\n", start) + 3)}check_workspace_drive\n`;
		const drive = mkdtempSync(join(tmpdir(), "ovl-slice-drive-"));
		const run = (workspace: string) =>
			spawnSync(
				"bash",
				[
					"-c",
					`set -uo pipefail
stamp() { echo "stamp $*"; }
refuse() { echo "refused $*"; exit 1; }
mountpoint() { return 0; }
${block}`,
				],
				{
					env: {
						PATH: process.env.PATH,
						SUPERSET_WORKSPACE_DRIVE_DIR: drive,
						SUPERSET_WORKSPACE_DRIVE_OWNER: join(drive, "owner"),
						SUPERSET_SANDBOX_WORKSPACE_ID: workspace,
					},
					encoding: "utf8",
				},
			);
		expect(run("ws-a")).toMatchObject({
			status: 0,
			stdout: "stamp drive.owned\n",
		});
		expect(readFileSync(join(drive, "owner"), "utf8")).toBe("ws-a\n");
		expect(run("ws-a").status).toBe(0);
		writeFileSync(join(drive, "owner"), "ws-b\n");
		expect(run("ws-a")).toMatchObject({
			status: 1,
			stdout: expect.stringContaining("belongs to workspace ws-b"),
		});
	});

	test("each boot starts its logs empty in place, so a writer that outlived the last boot keeps writing to the live file", () => {
		const start = boot.indexOf("# Each boot starts its own logs");
		const block = boot.slice(start, boot.indexOf("\ndone\n", start) + 6);
		const dir = mkdtempSync(join(tmpdir(), "boot-logs-"));
		const run = spawnSync(
			"bash",
			[
				"-c",
				`set -uo pipefail
install() { : >"\${@: -1}"; }
echo old >"$SUPERSET_LOG_DIR/memguard.log"
exec 3>>"$SUPERSET_LOG_DIR/memguard.log"
${block}
echo new >&3`,
			],
			{
				env: {
					PATH: process.env.PATH,
					SUPERSET_BOOT_LOG: join(dir, "boot.log"),
					SUPERSET_LOG_DIR: dir,
					SUPERSET_USER: "ubuntu",
				},
				encoding: "utf8",
			},
		);
		expect(run.status).toBe(0);
		expect(readFileSync(join(dir, "memguard.prev.log"), "utf8")).toBe("old\n");
		expect(readFileSync(join(dir, "memguard.log"), "utf8")).toBe("new\n");
		expect(readFileSync(join(dir, "boot.log"), "utf8")).toBe("");
		expect(existsSync(join(dir, "desktop.log"))).toBe(true);
	});

	test("bind_drive binds the four directories of a drive that has workspace/, skips mounted ones, writes back within 5 s, fsyncs git's objects, and does nothing otherwise", () => {
		const drive = mkdtempSync(join(tmpdir(), "drive-layout-"));
		const start = boot.indexOf("bind_drive() {");
		const run = (mounted: boolean) =>
			spawnSync(
				"bash",
				[
					"-c",
					`stamp() { echo "stamp $*"; }
mountpoint() { return ${mounted ? 0 : 1}; }
mkdir() { :; }
mount() { echo "mount $*"; }
sysctl() { echo "sysctl $*"; }
git() { echo "git $*"; }
${boot.slice(start, boot.indexOf("\n}\n", start) + 3)}
bind_drive`,
				],
				{
					env: {
						SUPERSET_DRIVE_WORKSPACE_DIR: join(drive, "workspace"),
						SUPERSET_DRIVE_HOME_DIR: "/d/home",
						SUPERSET_DRIVE_STATE_DIR: "/d/state",
						SUPERSET_DRIVE_DOCKER_DIR: "/d/docker",
						SUPERSET_WORKSPACE_DIR: "/workspace",
						SUPERSET_USER_HOME: "/home/ubuntu",
						SUPERSET_STATE_DIR: "/var/lib/superset",
						SUPERSET_DOCKER_DIR: "/var/lib/docker",
					},
					encoding: "utf8",
				},
			);
		expect(run(false)).toMatchObject({ status: 0, stdout: "" });
		mkdirSync(join(drive, "workspace"));
		expect(run(false).stdout).toBe(
			`mount --bind ${drive}/workspace /workspace
mount --bind /d/home /home/ubuntu
mount --bind /d/state /var/lib/superset
mount --bind /d/docker /var/lib/docker
sysctl -qw vm.dirty_expire_centisecs=500 vm.dirty_writeback_centisecs=100
git config --system core.fsync objects
stamp drive.bound
`,
		);
		expect(run(true).stdout).toBe(
			`sysctl -qw vm.dirty_expire_centisecs=500 vm.dirty_writeback_centisecs=100
git config --system core.fsync objects
stamp drive.bound
`,
		);
	});

	test("the overlay carries each mount in once, parents first, read-only where it was", () => {
		const read = /^\tdone < <\((findmnt .*)\)$/m.exec(overlayRoot)?.[1];
		expect(read).toBeDefined();
		const result = spawnSync(
			"bash",
			[
				"-c",
				`findmnt() { printf '%s\\n' "/opt/agents ro,nosuid" "/ rw" "/dev rw,nosuid" "/dev/pts rw" "/etc/ca.pem ro"; }\n${read}`,
			],
			{ encoding: "utf8" },
		);
		expect(result.stdout.trim().split("\n")).toEqual([
			"/ 0",
			"/dev 0",
			"/dev/pts 0",
			"/etc/ca.pem 1",
			"/opt/agents 1",
		]);
	});

	test("the overlay's upper image is mounted through a direct-I/O loop device", () => {
		const start = overlayRoot.indexOf("mount_upper_fs() {");
		const image = join(
			mkdtempSync(join(tmpdir(), "ovl-slice-upper-")),
			"upper.img",
		);
		writeFileSync(image, "");
		const result = spawnSync(
			"bash",
			[
				"-c",
				`set -euo pipefail
mountpoint() { return 1; }
mkdir() { :; }
e2fsck() { :; }
losetup() { echo "losetup $*" >&2; echo /dev/loop7; }
mount() { echo "mount $*" >&2; }
${overlayRoot.slice(start, overlayRoot.indexOf("\n}\n", start) + 3)}
mount_upper_fs`,
			],
			{
				env: { PATH: process.env.PATH, IMAGE: image, UPPER_FS: "/upper" },
				encoding: "utf8",
			},
		);
		expect(result).toMatchObject({
			status: 0,
			stderr: `losetup --direct-io=on --find --show ${image}
mount -o noatime,nodelalloc /dev/loop7 /upper
`,
		});
	});

	test("a wake repairs an upper image e2fsck -p gives up on, and refuses only one -y cannot repair", () => {
		const start = overlayRoot.indexOf("mount_upper_fs() {");
		const dir = mkdtempSync(join(tmpdir(), "ovl-repair-"));
		writeFileSync(join(dir, "upper.img"), "");
		const log = join(dir, "boot.log");
		writeFileSync(log, "");
		const wake = (repairExit: number) =>
			spawnSync(
				"bash",
				[
					"-c",
					`set -euo pipefail
refuse() { echo "$*" >&2; exit 1; }
mountpoint() { return 1; }
mkdir() { :; }
e2fsck() { [ "$1" = -p ] && return 4; return ${repairExit}; }
losetup() { echo /dev/loop7; }
mount() { echo mounted; }
${overlayRoot.slice(start, overlayRoot.indexOf("\n}\n", start) + 3)}
mount_upper_fs`,
				],
				{
					env: {
						PATH: process.env.PATH,
						IMAGE: join(dir, "upper.img"),
						UPPER_FS: "/upper",
						SUPERSET_BOOT_LOG: log,
					},
					encoding: "utf8",
				},
			);
		expect(wake(4)).toMatchObject({ status: 1, stdout: "" });
		expect(wake(1)).toMatchObject({ status: 0, stdout: "mounted\n" });
		expect(readFileSync(log, "utf8")).toMatch(
			/^\d{13} overlay\.repaired e2fsck=4\n$/,
		);
	});

	const retireTmp = (shims: string) => {
		const start = overlayRoot.indexOf("retire_tmp() {");
		const end = overlayRoot.indexOf("\ninner() {", start);
		const fs = mkdtempSync(join(tmpdir(), "ovl-retire-tmp-"));
		mkdirSync(join(fs, "upper/tmp/old"), { recursive: true });
		writeFileSync(join(fs, "upper/tmp/old/file"), "x");
		const result = spawnSync(
			"bash",
			[
				"-c",
				`set -euo pipefail\n${shims}\n${overlayRoot.slice(start, end)}\nretire_tmp "$UPPER_FS/upper"\nstat -c %a "$UPPER_FS/upper/tmp"; ls -A "$UPPER_FS/upper/tmp"\nls -A "$TRASH" 2>/dev/null | wc -l; empty_trash; ls -A "$TRASH" 2>/dev/null | wc -l`,
			],
			{
				env: { PATH: process.env.PATH, UPPER_FS: fs, TRASH: join(fs, "trash") },
				encoding: "utf8",
			},
		);
		return { status: result.status, lines: result.stdout.trim().split("\n") };
	};

	test("/tmp starts empty, and the old one waits in the trash beside the upper", () => {
		expect(retireTmp("")).toEqual({ status: 0, lines: ["1777", "1", "0"] });
	});

	test("on a full disk /tmp still starts empty", () => {
		expect(
			retireTmp(`mkdir() { [ "$1" != -p ] && [ ! -e "$UPPER_FS/refused" ] && : > "$UPPER_FS/refused" && return 1; command mkdir "$@"; }
mv() { return 1; }`),
		).toEqual({ status: 0, lines: ["1777", "0", "0"] });
	});

	const emptyTrash = (trash: boolean) => {
		const fs = mkdtempSync(join(tmpdir(), "ovl-empty-trash-"));
		if (trash) mkdirSync(join(fs, "trash/tmp.1/old"), { recursive: true });
		writeFileSync(join(fs, "host-service.ready"), "");
		const emptyTrash = /^empty_trash\(\) .*$/m.exec(overlayRoot)?.[0];
		const start = overlayRoot.indexOf("\t__empty_trash)\n");
		const body = overlayRoot.slice(
			overlayRoot.indexOf("\n", start) + 1,
			overlayRoot.indexOf(";;", start),
		);
		const result = spawnSync(
			"bash",
			[
				"-c",
				`set -euo pipefail\nionice() { return 1; }\nrenice() { return 1; }\n${emptyTrash}\n${body}`,
			],
			{
				env: {
					PATH: process.env.PATH,
					TRASH: join(fs, "trash"),
					SUPERSET_RUN_DIR: fs,
					SUPERSET_BOOT_LOG: join(fs, "boot.log"),
				},
				encoding: "utf8",
			},
		);
		return {
			status: result.status,
			left: trash ? readdirSync(join(fs, "trash")) : [],
			log: readFileSync(join(fs, "boot.log"), "utf8"),
		};
	};

	test("the trash is emptied when the box refuses idle priority, and the boot log says so once", () => {
		const { status, left, log } = emptyTrash(true);
		expect({ status, left }).toEqual({ status: 0, left: [] });
		expect(log).toMatch(/^\d+ overlay\.trash\.emptied entries=1 ms=\d+\n$/);
	});

	test("a drive's first boot, with no trash yet, still logs its line", () => {
		expect(emptyTrash(false).log).toMatch(
			/^\d+ overlay\.trash\.emptied entries=0 ms=\d+\n$/,
		);
	});

	test("a wake drops the upper's copy of the trust store, so the firewall's new CA comes from the lower", () => {
		const start = overlayRoot.indexOf("TRUST_STORE=");
		const end = overlayRoot.indexOf("\n# A large /tmp", start);
		const prepareUpper = overlayRoot
			.slice(start, end)
			.replace("os.setxattr(", "(lambda *_: None)(");
		const fs = mkdtempSync(join(tmpdir(), "ovl-trust-store-"));
		const upper = join(fs, "upper");
		for (const file of [
			"etc/ssl/certs/ca-certificates.crt",
			"etc/ssl/certs/java/cacerts",
			"etc/pki/ca-trust/source/blocklist/vercel-untrusted-roots.pem",
			"etc/ssl/certs/my-company-ca.pem",
		]) {
			mkdirSync(join(upper, file, ".."), { recursive: true });
			writeFileSync(join(upper, file), "x");
		}
		mkdirSync(join(fs, "bundle/current"), { recursive: true });
		writeFileSync(join(fs, "bundle/current/tools.tsv"), "");
		const result = spawnSync(
			"bash",
			[
				"-c",
				`set -euo pipefail\nretire_tmp() { :; }\n${prepareUpper}\nprepare_upper "$UPPER"`,
			],
			{
				env: {
					PATH: process.env.PATH,
					UPPER: upper,
					SUPERSET_BUNDLE_ROOT: join(fs, "bundle"),
					SUPERSET_USER_HOME: "/home/ubuntu",
					SUPERSET_WORKSPACE_DIR: "/workspace",
					SUPERSET_OVERLAY_SHARED_DIRS: "/etc/superset /etc/codex",
				},
				encoding: "utf8",
			},
		);
		expect(result.status).toBe(0);
		expect(readdirSync(join(upper, "etc/ssl/certs")).sort()).toEqual([
			"java",
			"my-company-ca.pem",
		]);
		expect(readdirSync(join(upper, "etc/ssl/certs/java"))).toEqual([]);
		expect(existsSync(join(upper, "etc/pki/ca-trust"))).toBe(false);
	});

	test("prepare_upper removes stale agent links and clears their opaque parents, leaving the lower links intact", () => {
		const start = overlayRoot.indexOf("TRUST_STORE=");
		const prepareUpper = overlayRoot
			.slice(start, overlayRoot.indexOf("\n# A large /tmp", start))
			.replace("os.setxattr(", "(lambda *_: None)(")
			.replace("os.removexattr(", "(lambda path, _: print(path))(");
		const fs = mkdtempSync(join(tmpdir(), "ovl-agents-"));
		const upper = join(fs, "upper");
		const lower = join(fs, "lower");
		const agents = join(fs, "agents");
		for (const dir of [upper, lower]) {
			mkdirSync(join(dir, "usr/local/bin"), { recursive: true });
		}
		mkdirSync(agents);
		mkdirSync(join(fs, "bundle/current"), { recursive: true });
		writeFileSync(join(fs, "bundle/current/tools.tsv"), "");
		const target = `${agents}/agy/${"a".repeat(64)}/antigravity`;
		symlinkSync(target, join(lower, "usr/local/bin/agy"));
		symlinkSync("/missing/old-agent", join(upper, "usr/local/bin/agy"));
		writeFileSync(join(upper, "usr/local/keep"), "keep");
		const run = () =>
			spawnSync(
				"bash",
				[
					"-c",
					`set -euo pipefail\nretire_tmp() { :; }\n${prepareUpper}\nprepare_upper "$UPPER"`,
				],
				{
					env: {
						PATH: process.env.PATH,
						UPPER: upper,
						SUPERSET_BUNDLE_ROOT: join(fs, "bundle"),
						SUPERSET_AGENTS_DIR: agents,
						SUPERSET_USER_HOME: "/home/ubuntu",
						SUPERSET_WORKSPACE_DIR: "/workspace",
						SUPERSET_OVERLAY_SHARED_DIRS: "",
					},
					encoding: "utf8",
				},
			);
		expect(run().status).toBe(0);
		for (const invalid of ["{", "null", "{}"]) {
			writeFileSync(join(agents, "manifest.json"), invalid);
			expect(run().status).toBe(0);
		}
		expect(readlinkSync(join(upper, "usr/local/bin/agy"))).toBe(
			"/missing/old-agent",
		);
		writeFileSync(
			join(agents, "manifest.json"),
			JSON.stringify([
				{ name: "agy", sha: "a".repeat(64), bin: "antigravity" },
				{ name: "../keep" },
				{ name: "" },
				null,
			]),
		);
		const result = run();
		expect(result).toMatchObject({ status: 0, stderr: "" });
		for (const parent of ["usr/local/bin", "usr/local", "usr"]) {
			expect(result.stdout.split("\n")).toContain(join(upper, parent));
		}
		expect(readdirSync(join(upper, "usr/local/bin"))).toEqual([]);
		expect(readlinkSync(join(lower, "usr/local/bin/agy"))).toBe(target);
		expect(readFileSync(join(upper, "usr/local/keep"), "utf8")).toBe("keep");
	});

	const rootfsPass = () => {
		const start = boot.indexOf("installed=");
		const block = boot.slice(start, boot.indexOf("\nfi\n", start) + 4);
		const root = mkdtempSync(join(tmpdir(), "rootfs-stamp-"));
		writeFileSync(
			join(root, "setup"),
			'#!/usr/bin/env bash\necho "setup $*"\nexit "$APPLY_EXIT"\n',
			{ mode: 0o755 },
		);
		writeFileSync(join(root, "current.bundle-hash"), "new\n");
		const log = join(root, "log");
		const stampFile = join(root, "rootfs.bundle-hash");
		const run = (env: Record<string, string>) => {
			writeFileSync(log, "");
			spawnSync(
				"bash",
				[
					"-c",
					`stamp() { echo "stamp $1" >> "$SUPERSET_BOOT_LOG"; }\n${block}`,
				],
				{
					env: {
						PATH: process.env.PATH,
						BUNDLE: root,
						SUPERSET_BUNDLE_ROOT: root,
						SUPERSET_BOOT_LOG: log,
						SUPERSET_SANDBOX_OVERLAY: "1",
						APPLY_EXIT: "0",
						...env,
					},
				},
			);
			return readFileSync(log, "utf8");
		};
		return { run, stampFile };
	};
	const applied = "stamp rootfs.start\nsetup apply-rootfs\nstamp rootfs.end\n";

	test("an overlay box applies the rootfs only when its disk has not had this bundle's", () => {
		const { run, stampFile } = rootfsPass();
		writeFileSync(stampFile, "old\n");
		expect(run({})).toBe(applied);
		expect(run({})).toBe("stamp rootfs.current new\n");
		expect(run({ SUPERSET_SANDBOX_OVERLAY: "" })).toBe(applied);
	});

	test("an apply-rootfs that fails leaves no stamp, so the next boot applies again", () => {
		const { run, stampFile } = rootfsPass();
		expect(run({ APPLY_EXIT: "1" })).toBe(applied);
		expect(existsSync(stampFile)).toBe(false);
		expect(run({ APPLY_EXIT: "1" })).toBe(applied);
	});

	test("an agent whose binary is missing never replaces an existing link, and is stamped", () => {
		const start = boot.indexOf("link_agents() {");
		const body = boot.slice(start, boot.indexOf("\n}\n", start) + 3);
		const dir = mkdtempSync(join(tmpdir(), "agents-"));
		const bin = mkdtempSync(join(tmpdir(), "agents-bin-"));
		const sha = "a".repeat(64);
		writeFileSync(
			join(dir, "manifest.json"),
			JSON.stringify([
				{ name: "kept", sha, bin: "kept" },
				{ name: "fresh", sha, bin: "fresh" },
			]),
		);
		writeFileSync(join(bin, "kept"), "#!/bin/sh\n", { mode: 0o755 });
		const result = spawnSync(
			"bash",
			[
				"-c",
				`stamp() { echo "stamp $*"; }
refuse() { echo "refused $*"; exit 1; }
find() { :; }
${body.replaceAll("/usr/local/bin", bin)}
link_agents`,
			],
			{
				env: { PATH: process.env.PATH, SUPERSET_AGENTS_DIR: dir },
				encoding: "utf8",
			},
		);
		expect(result.stdout).toBe(
			`stamp agents.missing kept ${sha.slice(0, 12)}\nstamp agents.linked 1 from ${dir}\n`,
		);
		expect(readFileSync(join(bin, "kept"), "utf8")).toBe("#!/bin/sh\n");
		expect(readlinkSync(join(bin, "fresh"))).toBe(`${dir}/fresh/${sha}/fresh`);
	});

	test("starts memguard after host-service, detached from the boot lock", () => {
		const hostStart = boot.indexOf("start_host_service\n");
		const memguardStart = boot.indexOf("/usr/local/bin/superset-memguard >>");
		expect(hostStart).toBeGreaterThan(0);
		expect(memguardStart).toBeGreaterThan(hostStart);
		expect(boot.slice(memguardStart)).toMatch(
			/superset-memguard >> [^\n]* 9>&- &/,
		);
	});

	test("memguard ranks the box above sessions above everything else, and never pid 1", () => {
		expect(memguard).toMatch(/host_pid.*\n\s*want=-900/);
		expect(memguard).toMatch(/claude.*codex.*\n\s*want=-300/);
		expect(memguard).toMatch(
			/Xvnc.*xfce4-session.*xfwm4.*websockify.*\n\s*want=-300/,
		);
		expect(memguard).toMatch(/\[ "\$pid" = 1 \]/);
		expect(memguard).toMatch(
			/victim_at_or_above 500 \|\| victim_at_or_above 0 \|\| victim_at_or_above -300/,
		);
	});

	test("nothing turns swap on, and an earlier bundle's swapfiles are removed", () => {
		expect(boot).not.toMatch(/swapon/);
		expect(memguard).not.toMatch(/swapon|mkswap|fallocate/);
		expect(memguard).toMatch(
			/\/var\/swap\/superset-\*.*swapoff "\$f".*rm -f "\$f"/,
		);
		expect(boot).toMatch(/rm -f \/swapfile/);
	});

	test("memguard reaps below the floor, or a check before a fast fall reaches it", () => {
		expect(memguard).toMatch(
			/if \[ \$\(\( mem_avail - drop \)\) -lt "\$floor" \]; then\n\s*scan\n\s*victim=/,
		);
	});

	test("memguard's loop forks nothing between checks, and kills before it logs", () => {
		expect(memguard).not.toMatch(/^\s*sleep /m);
		expect(memguard).toMatch(/pause 0\.25\ndone\s*$/);
		expect(memguard).toMatch(
			/kill -9 "\$victim" 2>\/dev\/null &&\n\s*log "reap /,
		);
	});

	test("memguard logs pressure it cannot relieve once per episode, not every check", () => {
		expect(memguard).toMatch(
			/\[ "\$pressed" = 1 \] \|\| log "pressure [^\n]*\n\s*pressed=1\n\s*else\n\s*pressed=0/,
		);
	});

	test("a process that exits during a memguard scan writes no error to its log", () => {
		expect(memguard).not.toMatch(/[<>] "[^"]*" 2>\/dev\/null/);
		expect(memguard).toMatch(/2>\/dev\/null < "\$p\/status"/);
	});

	test("starts host-service after only the before-host steps; the rest run detached after it", () => {
		const hostSteps = boot.indexOf('"$BUNDLE/setup" run-steps before-host');
		const link = boot.indexOf("\nlink_agents\n");
		const host = boot.indexOf("\nstart_host_service\n");
		const rest = boot.indexOf("\tafter_host_passes\n");
		const desktop = boot.indexOf("/usr/local/bin/superset-desktop-init");
		expect(hostSteps).toBeGreaterThan(0);
		expect(link).toBeGreaterThan(hostSteps);
		expect(host).toBeGreaterThan(link);
		expect(rest).toBeGreaterThan(host);
		expect(desktop).toBeGreaterThan(rest);
		expect(boot).toMatch(/stamp "agents\.unavailable/);
	});

	test("marks the checkout ready only once the remaining steps are done", () => {
		const rest = boot.indexOf("\tafter_host_passes\n");
		const ready = boot.indexOf('/checkout.ready" && start_hook');
		expect(ready).toBeGreaterThan(rest);
		expect(boot.slice(rest, ready)).toMatch(/wait "\$checkout_pid"/);
	});

	describe("on an overlay root", () => {
		const branchEnd = '\n\tplatform_passes "$@"\nfi\n';
		const from = boot.indexOf("after_host_passes() {");
		const to = boot.indexOf(branchEnd);
		const routing = boot.slice(from, to + branchEnd.length);

		test("the overlay branch is where the tests below cut it", () => {
			expect(from).toBeGreaterThan(0);
			expect(to).toBeGreaterThan(from);
		});
		// What runs, in order, from the overlay branch to the detached passes.
		const run = (env: Record<string, string>) => {
			const bin = mkdtempSync(join(tmpdir(), "ovl-slice-boot-"));
			const calls = join(bin, "calls");
			writeFileSync(calls, "");
			mkdirSync(join(bin, "bundle"));
			symlinkSync(bin, join(bin, "bundle", "current"));
			for (const [name, body] of Object.entries({
				setup: 'echo "setup $*" >> "$CALLS"',
				overlay:
					'[ "$1" = status ] && { echo "$NAMESPACE"; exit 0; }; echo "overlay $1" >> "$CALLS"',
			})) {
				writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`, {
					mode: 0o755,
				});
			}
			const result = spawnSync(
				"bash",
				[
					"-c",
					`set -uo pipefail
stamp() { echo "stamp \${1%% *}" >> "$CALLS"; }
refuse() { echo refused >> "$CALLS"; exit 1; }
mountpoint() { return 0; }
findmnt() { echo overlay; }
platform_passes() { echo platform_passes >> "$CALLS"; BUNDLE="\${SUPERSET_BUNDLE_ROOT}/current"; }
${routing}
echo host-service >> "$CALLS"
after_host_passes`,
				],
				{
					env: {
						PATH: process.env.PATH,
						CALLS: calls,
						SUPERSET_BUNDLE_ROOT: join(bin, "bundle"),
						SUPERSET_BOOT_LOG: "/dev/null",
						SUPERSET_WORKSPACE_DRIVE_DIR: bin,
						SUPERSET_OVERLAY_ROOT_COMMAND: join(bin, "overlay"),
						NAMESPACE: "none",
						...env,
					},
					encoding: "utf8",
				},
			);
			return readFileSync(calls, "utf8")
				.split("\n")
				.filter((line) => line && !/^stamp (assets|steps)\./.test(line))
				.concat(`exit ${result.status}`);
		};

		const afterHost = [
			"host-service",
			"setup seed-home",
			"setup sync-assets",
			"setup run-steps after-host",
			"exit 0",
		];

		test("the platform passes run on the lower before the overlay is entered, the rest once inside after host-service; a box without one is unchanged", () => {
			expect(run({})).toEqual(["platform_passes", ...afterHost]);
			expect(run({ SUPERSET_SANDBOX_OVERLAY: "1" })).toEqual([
				"platform_passes",
				"stamp overlay.enter",
				"overlay enter",
				"exit 0",
			]);
			expect(
				run({ SUPERSET_SANDBOX_OVERLAY: "1", SUPERSET_OVERLAY_INNER: "1" }),
			).toEqual(["stamp overlay.inside", ...afterHost]);
		});

		test("a boot while the namespace is live leaves its lower alone and joins it", () => {
			expect(run({ SUPERSET_SANDBOX_OVERLAY: "1", NAMESPACE: "live" })).toEqual(
				[
					"stamp overlay.live",
					"stamp overlay.enter",
					"overlay enter",
					"exit 0",
				],
			);
		});
	});

	test("writes the cgroup's memory ceiling and CPU count for login shells", () => {
		expect(boot).toMatch(/SUPERSET_SANDBOX_MEMORY_MB/);
		expect(boot).toMatch(/SUPERSET_SANDBOX_VCPUS/);
		expect(boot).toMatch(/\/sys\/fs\/cgroup\/memory\.max/);
	});

	test("an inherited checkout is the same repository only when GitHub would say so", () => {
		const helper = /^same_repository\(\) \{[\s\S]*?^\}$/m.exec(boot)?.[0];
		expect(helper).toBeDefined();
		const requested = "https://github.com/ParadevAI/Paradev.git";
		const verdict = (baked: string) =>
			Bun.spawnSync([
				"bash",
				"-c",
				`${helper}\nsame_repository "$1" "$2"`,
				"-",
				baked,
				requested,
			]).exitCode === 0;
		expect(verdict("https://github.com/paradevai/paradev.git")).toBe(true);
		expect(verdict("https://GitHub.com/ParadevAI/Paradev/")).toBe(true);
		expect(verdict("https://github.com/paradevai/paradev")).toBe(true);
		expect(verdict("https://github.com/paradevai/paradev-other.git")).toBe(
			false,
		);
		expect(verdict("https://gitlab.com/paradevai/paradev.git")).toBe(false);
		expect(verdict("https://github.com/someone/paradev.git")).toBe(false);
		expect(verdict("")).toBe(false);
	});

	test("contract.sh sets every SUPERSET_ variable the overlay script reads under set -u", () => {
		const contract = renderContractShell();
		const text = readFileSync(
			join(
				import.meta.dir,
				"../bundle/rootfs/usr/local/bin/superset-overlay-root",
			),
			"utf8",
		);
		for (const [, name] of text.matchAll(/\$\{?(SUPERSET_[A-Z_]+)/g)) {
			expect(contract).toMatch(new RegExp(`^${name}=`, "m"));
		}
	});

	test.each([
		...CLOUD_AGENT_LAUNCH_ENV_NAMES,
	])("hands %s to host-service", (name) => {
		expect(boot).toMatch(new RegExp(`\\b${name}\\b`));
	});
});

describe("the log lines host-service reads", () => {
	test("every phase superset-boot stamps is in a family host-service sends", () => {
		const families = [...boot.matchAll(/\bstamp "([a-z][a-z0-9-]*)\./g)].map(
			(match) => match[1],
		);
		expect(families.length).toBeGreaterThan(30);
		expect(boot).not.toMatch(/\bstamp (\$|[^"])/);
		for (const family of new Set(families)) {
			expect(BOOT_PHASE_FAMILIES).toContain(family as never);
		}
	});

	test("memguard's own reap and pressure lines parse in host-service", () => {
		const log = /^log\(\) \{.*\}$/m.exec(memguard)?.[0];
		const reap = /^\s*log "reap [^"]*"/m.exec(memguard)?.[0];
		const pressure = /log "pressure [^"]*"/.exec(memguard)?.[0];
		expect([log, reap, pressure]).not.toContain(undefined);
		const script = [
			log,
			"declare -A CLASS=([9]='Web Content') RSS_KB=([9]=3174400) ADJ=([9]=-300)",
			"victim=9 mem_avail=512000 drop=204800 floor=665600",
			reap,
			pressure,
		].join("\n");
		const run = Bun.spawnSync(["bash", "-c", script]);
		const lines = run.stdout.toString().trim().split("\n");
		expect(lines.map(parseMemguardAction)).toEqual([
			{
				kind: "reap",
				at: expect.any(Number),
				rssMb: 3100,
				adj: -300,
				availableMb: 500,
				floorMb: 650,
			},
			{
				kind: "pressure",
				at: expect.any(Number),
				availableMb: 500,
				floorMb: 650,
			},
		]);
	});
});

describe("superset-quiesce", () => {
	const UPPER = "/var/lib/superset-overlay/upper";
	const DRIVE = "/mnt/drive";
	const box = () => mkdtempSync(join(tmpdir(), "quiesce-"));
	/** Runs it on a fake box in `dir` and returns what it called: `frozen` is already frozen by someone else, `broken` refuses. */
	const run = (
		dir: string,
		mode: string,
		{ frozen = [] as string[], broken = "" } = {},
	) => {
		const calls = join(dir, "calls");
		writeFileSync(calls, "");
		const { status } = spawnSync(
			"bash",
			[
				"-c",
				`mountpoint() { return 0; }
timeout() { echo "$1" >> ${dir}/limits; shift; "$@"; }
sync() { echo sync >> ${calls}; }
fstrim() { echo "fstrim $*" >> ${calls}; }
sleep() { echo "sleep $*" >> ${calls}; }
setsid() { echo "setsid $*" >> ${calls}; }
fsfreeze() {
	echo "fsfreeze $*" >> ${calls}
	case " ${frozen.join(" ")} " in *" $2 "*) [ "$1" = -f ] && { echo "fsfreeze: $2: freeze failed: Device or resource busy" >&2; return 1; } ;; esac
	[ "$2" != "${broken}" ] || { echo "fsfreeze: $2: freeze failed: Invalid argument" >&2; return 1; }
}
${quiesce.replace(". /etc/superset/contract.sh", "").replaceAll("/run/", `${dir}/`)}`,
				"superset-quiesce",
				mode,
			],
			{ env: { SUPERSET_WORKSPACE_DRIVE_DIR: DRIVE }, encoding: "utf8" },
		);
		return { status, calls: readFileSync(calls, "utf8").trim().split("\n") };
	};

	test("starts its own thaw, trims the upper image before it syncs, then freezes the upper image's fs before the drive it lives on", () => {
		expect(run(box(), "freeze")).toEqual({
			status: 0,
			calls: [
				"setsid -f superset-quiesce __watchdog",
				`fstrim ${UPPER}`,
				"sync",
				`fsfreeze -f ${UPPER}`,
				`fsfreeze -f ${DRIVE}`,
			],
		});
	});

	test("a freeze whose every step runs to its limit still ends before the stop's quiesce deadline", () => {
		const dir = box();
		run(dir, "freeze");
		const limits = readFileSync(join(dir, "limits"), "utf8")
			.trim()
			.split("\n")
			.map(Number);
		expect(limits).toHaveLength(4);
		expect(
			limits.reduce((sum, seconds) => sum + seconds, 0) * 1000,
		).toBeLessThan(SANDBOX_QUIESCE_DEADLINE_MS);
	});

	test("thaws in reverse only what it froze: a fs already frozen counts as frozen and stays so", () => {
		const one = box();
		expect(run(one, "freeze", { frozen: [DRIVE] }).status).toBe(0);
		expect(run(one, "thaw").calls).toEqual([`fsfreeze -u ${UPPER}`]);
		const both = box();
		run(both, "freeze");
		expect(run(both, "thaw").calls).toEqual([
			`fsfreeze -u ${DRIVE}`,
			`fsfreeze -u ${UPPER}`,
		]);
		expect(run(box(), "thaw").calls).toEqual([""]);
	});

	test("a second freeze keeps what the first froze in its own thaw", () => {
		const dir = box();
		run(dir, "freeze");
		expect(run(dir, "freeze", { frozen: [UPPER, DRIVE] }).status).toBe(0);
		expect(run(dir, "thaw").calls).toEqual([
			`fsfreeze -u ${DRIVE}`,
			`fsfreeze -u ${UPPER}`,
		]);
		expect(run(dir, "thaw").calls).toEqual([""]);
	});

	test("a new freeze stops the old watchdog by what it runs, never a process at a stale pid", async () => {
		const dir = box();
		const quiet = {
			stdin: "ignore",
			stdout: "ignore",
			stderr: "ignore",
		} as const;
		const running = (pid: number) =>
			spawnSync("ps", ["-o", "stat=", "-p", `${pid}`], { encoding: "utf8" })
				.stdout.trim()
				.replace(/^Z.*/, "");
		const stranger = Bun.spawn(["sleep", "30"], quiet);
		writeFileSync(join(dir, "superset-quiesce.watchdog"), `${stranger.pid}\n`);
		const old = join(dir, "superset-quiesce");
		writeFileSync(old, "sleep 30\n");
		const watchdog = Bun.spawn(["bash", old, "__watchdog"], quiet);
		try {
			await Bun.sleep(100);
			expect(running(stranger.pid)).not.toBe("");
			expect(running(watchdog.pid)).not.toBe("");
			run(dir, "freeze");
			await Bun.sleep(300);
			expect(running(stranger.pid)).not.toBe("");
			expect(stranger.signalCode).toBeNull();
			await watchdog.exited;
			expect(watchdog.signalCode).toBe("SIGTERM");
		} finally {
			stranger.kill();
			watchdog.kill();
		}
	});

	test("a freeze that fails halfway thaws what it froze and fails", () => {
		expect(run(box(), "freeze", { broken: DRIVE })).toEqual({
			status: 1,
			calls: [
				"setsid -f superset-quiesce __watchdog",
				`fstrim ${UPPER}`,
				"sync",
				`fsfreeze -f ${UPPER}`,
				`fsfreeze -f ${DRIVE}`,
				`fsfreeze -u ${DRIVE}`,
				`fsfreeze -u ${UPPER}`,
			],
		});
	});

	test("the watchdog thaws a freeze nobody undid, after longer than a frozen stop takes", () => {
		const dir = box();
		run(dir, "freeze", { frozen: [UPPER] });
		expect(run(dir, "__watchdog").calls).toEqual([
			"sleep 90",
			`fsfreeze -u ${DRIVE}`,
		]);
		expect(existsSync(join(dir, "superset-quiesce.frozen"))).toBe(false);
		expect(run(dir, "__watchdog").calls).toEqual(["sleep 90"]);
	});
});

test("the drive's and the upper's mount options reach the boot row as phases", () => {
	for (const script of [boot, overlayRoot]) {
		const fn = /^mount_opts\(\) \{.*\}$/m.exec(script)?.[0];
		const opts = (findmnt: string) =>
			spawnSync(
				"bash",
				["-c", `findmnt() { ${findmnt}; }\n${fn}\nmount_opts /mnt/drive`],
				{ encoding: "utf8" },
			).stdout;
		expect(opts("echo rw,relatime,data=ordered,Errors=remount-ro")).toBe(
			"rw.relatime.data-ordered.errors-remount-ro",
		);
		expect(opts("return 1")).toBe("unknown");
		expect(
			parseBootStamps(
				`1700000000000 boot.start\n1700000000001 drive.mounted.${opts("echo rw,data=ordered")}`,
			).map((stamp) => stamp.phase),
		).toEqual(["boot.start", "drive.mounted.rw.data-ordered"]);
	}
	expect(boot.indexOf('stamp "drive.mounted.')).toBeGreaterThan(
		boot.indexOf('stamp "boot.start'),
	);
	expect(overlayRoot).toMatch(/overlay\.upper\.%s.*mount_opts "\$UPPER_FS"/);
});
