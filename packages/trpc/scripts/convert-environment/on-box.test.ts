import { afterAll, expect, test } from "bun:test";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	renderContractShell,
	SANDBOX_PATHS,
} from "@superset/shared/sandbox/contract";

const dir = fs.mkdtempSync(join(tmpdir(), "on-box-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const script = (name: string) =>
	fs.readFileSync(join(import.meta.dir, "on-box", name), "utf8");

test("the on-box scripts never read the box's own contract, and every name they read is in the one the converter uploads", () => {
	const contract = renderContractShell();
	for (const name of ["move.sh", "check.sh"]) {
		expect(script(name)).not.toContain("/etc/superset/contract.sh");
		for (const variable of new Set(script(name).match(/SUPERSET_[A-Z_]+/g))) {
			expect(`${name} ${contract}`).toContain(`${variable}=`);
		}
	}
});

test("move.sh reads the contract beside it, not an old box's /etc/superset/contract.sh", () => {
	fs.writeFileSync(join(dir, "move.sh"), script("move.sh"));
	fs.writeFileSync(join(dir, "contract.sh"), renderContractShell());
	const run = Bun.spawnSync(["bash", join(dir, "move.sh")]);
	const stderr = run.stderr.toString();
	expect(stderr).not.toContain("unbound variable");
	expect(stderr).toContain(`no drive at ${SANDBOX_PATHS.workspaceDrive}`);
});
