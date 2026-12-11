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
	fs.writeFileSync(
		join(dir, "contract.sh"),
		`${renderContractShell()}SUPERSET_USER_HOME='${import.meta.dir}'\nSUPERSET_WORKSPACE_DIR='${import.meta.dir}'\n`,
	);
	const run = Bun.spawnSync(["bash", join(dir, "move.sh")]);
	const stderr = run.stderr.toString();
	expect(stderr).not.toContain("unbound variable");
	expect(stderr).toContain(`no drive at ${SANDBOX_PATHS.workspaceDrive}`);
});

test("move.sh fails when the home is empty or the workspace is missing, and moves an empty workspace", () => {
	const empty = join(dir, "empty-home");
	fs.mkdirSync(empty);
	const run = (home: string, workspace: string) => {
		fs.writeFileSync(join(dir, "move.sh"), script("move.sh"));
		fs.writeFileSync(
			join(dir, "contract.sh"),
			`${renderContractShell()}SUPERSET_USER_HOME='${home}'\nSUPERSET_WORKSPACE_DIR='${workspace}'\n`,
		);
		return Bun.spawnSync(["bash", join(dir, "move.sh")]);
	};
	const emptyHome = run(empty, import.meta.dir);
	expect(emptyHome.exitCode).toBe(1);
	expect(emptyHome.stderr.toString()).toContain(`nothing to move at ${empty}`);
	const noWorkspace = run(import.meta.dir, join(dir, "gone"));
	expect(noWorkspace.exitCode).toBe(1);
	expect(noWorkspace.stderr.toString()).toContain(
		`nothing to move at ${join(dir, "gone")}`,
	);
	const emptyWorkspace = run(import.meta.dir, empty);
	expect(emptyWorkspace.stderr.toString()).not.toContain("nothing to move");
	expect(emptyWorkspace.stderr.toString()).toContain("no drive at");
});

test("check.sh reports only the dpkg --audit lines the golden did not already have", () => {
	const bin = join(dir, "audit-bin");
	fs.mkdirSync(bin, { recursive: true });
	fs.writeFileSync(
		join(bin, "dpkg"),
		"#!/bin/sh\nprintf 'old half-configured\\nnew broken\\n'\n",
		{ mode: 0o755 },
	);
	fs.writeFileSync(join(dir, "check.sh"), script("check.sh"));
	fs.writeFileSync(join(dir, "contract.sh"), renderContractShell());
	fs.writeFileSync(join(dir, "audit"), "old half-configured\n");
	const run = Bun.spawnSync(["bash", join(dir, "check.sh"), "new-audit", dir], {
		env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
	});
	expect(run.stdout.toString()).toBe("new broken\n");
});

function homeAgain(name: string, source: string, drive: string) {
	const at = join(dir, name);
	const [home, copy] = [join(at, "home"), join(at, "drive")];
	const write = (root: string, files: string) => {
		for (const spec of files.split(" ").filter(Boolean)) {
			const [path = "", content = ""] = spec.split("=");
			fs.mkdirSync(join(root, path, ".."), { recursive: true });
			fs.writeFileSync(join(root, path), content);
		}
	};
	fs.mkdirSync(home, { recursive: true });
	fs.mkdirSync(copy, { recursive: true });
	write(home, source);
	write(copy, drive);
	for (const file of ["check.sh", "rootdiff.py"])
		fs.writeFileSync(join(at, file), script(file));
	fs.writeFileSync(
		join(at, "contract.sh"),
		`${renderContractShell()}SUPERSET_USER_HOME='${home}'\nSUPERSET_DRIVE_HOME_DIR='${copy}'\n`,
	);
	const out = Bun.spawnSync(["bash", join(at, "check.sh"), "home-again", at])
		.stdout.toString()
		.split("\n");
	const tree = Bun.spawnSync(["bash", join(at, "check.sh"), "home-tree", copy])
		.stdout.toString()
		.trim();
	return { out, tree, copy };
}

test("home-again re-copies only the bucket that differs, and leaves the caches out of the digest but names them", () => {
	const { out, tree, copy } = homeAgain(
		"home-again",
		".local/bin/a=1 .local/bin/b=1 .bashrc=x .cache/pip/c=new",
		".local/bin/a=1 .bashrc=x .cache/pip/c=old",
	);
	expect(out[0]).toBe("recopied .local/bin");
	expect(fs.readFileSync(join(copy, ".local/bin/b"), "utf8")).toBe("1");
	expect(fs.readFileSync(join(copy, ".cache/pip/c"), "utf8")).toBe("old");
	expect(out[1]).toBe(`home ${tree}`);
	expect(tree).toEndWith("uncompared=.cache");
});

test("home-again removes from the drive a bucket the source no longer has", () => {
	const { out, copy } = homeAgain(
		"home-gone",
		".bashrc=x",
		".bashrc=x .old/f=1",
	);
	expect(out[0]).toBe("recopied .old .old/f");
	expect(fs.existsSync(join(copy, ".old/f"))).toBe(false);
});

function newAudit(name: string, now: string, golden: string | null, exit = 0) {
	const at = join(dir, name);
	fs.mkdirSync(join(at, "bin"), { recursive: true });
	fs.writeFileSync(
		join(at, "bin/dpkg"),
		`#!/bin/sh\nprintf '${now}'\nexit ${exit}\n`,
		{
			mode: 0o755,
		},
	);
	fs.writeFileSync(join(at, "check.sh"), script("check.sh"));
	fs.writeFileSync(join(at, "contract.sh"), renderContractShell());
	if (golden !== null) fs.writeFileSync(join(at, "audit"), golden);
	return Bun.spawnSync(["bash", join(at, "check.sh"), "new-audit", at], {
		env: { ...process.env, PATH: `${join(at, "bin")}:${process.env.PATH}` },
	}).stdout.toString();
}

test("check.sh reports a package the golden had in one dpkg --audit section that is now in another", () => {
	expect(
		newAudit(
			"audit-moved",
			"Half configured:\\n cowsay\\n",
			"Unpacked only:\n cowsay\n",
		),
	).toBe("Half configured:\n cowsay\n");
});

test("check.sh reports every dpkg --audit line when the golden's audit was clean and dpkg exits 1", () => {
	expect(newAudit("audit-clean", "Half configured:\\n cowsay\\n", "", 1)).toBe(
		"Half configured:\n cowsay\n",
	);
});

test("check.sh reports a missing golden audit instead of passing", () => {
	const out = newAudit("audit-missing", "", null);
	expect(out).toContain("no golden audit at");
});
