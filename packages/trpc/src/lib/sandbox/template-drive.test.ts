import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SANDBOX_PATHS } from "@superset/shared/sandbox/contract";
import { SEAL_TEMPLATE_SCRIPT } from "./template-drive";

function sealBox() {
	const overlay = mkdtempSync(join(tmpdir(), "seal-"));
	const script = SEAL_TEMPLATE_SCRIPT.replace(
		`. ${SANDBOX_PATHS.contract}`,
		"SUPERSET_OVERLAY_ROOT_COMMAND=false",
	).replace(SANDBOX_PATHS.driveOverlay, overlay);
	return {
		upper: join(overlay, "upper"),
		seal: () => spawnSync("bash", ["-c", script], { encoding: "utf8" }),
	};
}

test("a seal drops the build's leftovers from the upper directory, and a second seal succeeds and changes nothing", () => {
	const { upper, seal } = sealBox();
	const kept = ["etc/environment", "etc/ssh/sshd_config", "usr/local/bin/tool"];
	const dropped = [
		"var/cache/apt/pkgcache.bin",
		"var/lib/apt/lists/index",
		"var/log/syslog",
		"root/.bash_history",
		"etc/ssh/ssh_host_ed25519_key",
	];
	for (const file of [...kept, ...dropped]) {
		mkdirSync(join(upper, file, ".."), { recursive: true });
		writeFileSync(join(upper, file), "");
	}
	for (const _ of [1, 2]) {
		expect(seal().status).toBe(0);
		expect(kept.filter((file) => !existsSync(join(upper, file)))).toEqual([]);
		expect(dropped.filter((file) => existsSync(join(upper, file)))).toEqual([]);
	}
});

test("a seal on a box whose scripts keep no upper directory fails instead of sealing nothing", () => {
	expect(sealBox().seal()).toMatchObject({
		status: 1,
		stderr: expect.stringContaining("no overlay upper at"),
	});
});
