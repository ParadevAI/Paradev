import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	renderContractShell,
	SANDBOX_PATHS,
} from "@superset/shared/sandbox/contract";
import { SEAL_TEMPLATE_SCRIPT } from "./template-drive";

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
