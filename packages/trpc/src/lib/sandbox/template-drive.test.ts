import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	renderContractShell,
	SANDBOX_PATHS,
} from "@superset/shared/sandbox/contract";
import {
	SCRUB_TEMPLATE_UPPER_SCRIPT,
	SEAL_TEMPLATE_SCRIPT,
} from "./template-drive";

test("a seal that runs again after the upper is unmounted succeeds and changes nothing", () => {
	const dir = mkdtempSync(join(tmpdir(), "seal-"));
	writeFileSync(join(dir, "contract.sh"), renderContractShell());
	for (const command of ["mountpoint", "umount"]) {
		writeFileSync(join(dir, command), `#!/bin/sh\necho ${command}\nexit 1\n`);
		chmodSync(join(dir, command), 0o755);
	}
	const run = spawnSync(
		"bash",
		[
			"-c",
			SEAL_TEMPLATE_SCRIPT.replace(
				SANDBOX_PATHS.contract,
				join(dir, "contract.sh"),
			),
		],
		{ env: { PATH: `${dir}:${process.env.PATH}` }, encoding: "utf8" },
	);
	expect(run.status).toBe(0);
	expect(run.stdout).toBe("mountpoint\n");
});

function runScrub(failing: string[] = []) {
	const dir = mkdtempSync(join(tmpdir(), "scrub-"));
	const drive = join(dir, "drive");
	const upperFs = join(dir, "upper-fs");
	const calls = join(dir, "calls");
	mkdirSync(drive);
	writeFileSync(join(drive, "upper.img"), "");
	writeFileSync(calls, "");
	for (const command of ["mount", "sync", "fstrim", "umount", ...failing]) {
		writeFileSync(
			join(dir, command),
			`#!/bin/sh\necho ${command} >> ${calls}\n${failing.includes(command) ? "exit 1\n" : ""}`,
		);
		chmodSync(join(dir, command), 0o755);
	}
	return {
		upperFs,
		run: () => {
			const { status } = spawnSync(
				"bash",
				[
					"-euo",
					"pipefail",
					"-c",
					SCRUB_TEMPLATE_UPPER_SCRIPT.replaceAll(
						SANDBOX_PATHS.workspaceDrive,
						drive,
					).replaceAll("/var/lib/superset-overlay/upper", upperFs),
				],
				{ env: { PATH: `${dir}:${process.env.PATH}` } },
			);
			return { status, calls: readFileSync(calls, "utf8") };
		},
	};
}

test("a template scrub mounts the upper, drops the saver's identity and temp files from it, commits the frees before it trims, and unmounts", () => {
	const scrub = runScrub();
	const kept = ["upper/etc/environment", "upper/etc/ssh/sshd_config"];
	const dropped = [
		"upper/root/.config/gh/hosts.yml",
		"upper/etc/ssh/ssh_host_ed25519_key",
		"upper/var/log/syslog",
		"upper/var/cache/apt/pkgcache.bin",
		"upper/var/lib/apt/lists/lock",
		"upper/tmp/token",
		"upper/var/tmp/token",
		"trash/tmp.1/token",
	];
	for (const file of [...kept, ...dropped]) {
		mkdirSync(join(scrub.upperFs, file, ".."), { recursive: true });
		writeFileSync(join(scrub.upperFs, file), "");
	}
	expect(scrub.run()).toEqual({
		status: 0,
		calls: "mount\nsync\nfstrim\numount\n",
	});
	expect(kept.filter((file) => !existsSync(join(scrub.upperFs, file)))).toEqual(
		[],
	);
	expect(
		dropped.filter((file) => existsSync(join(scrub.upperFs, file))),
	).toEqual([]);
});

test("a template scrub that fails after the mount still unmounts the upper", () => {
	expect(runScrub(["rm"]).run()).toEqual({
		status: 1,
		calls: "mount\nrm\numount\n",
	});
});
