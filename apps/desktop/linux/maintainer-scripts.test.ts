// biome-ignore-all lint/suspicious/noTemplateCurlyInString: ${executable} is an electron-builder template placeholder
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
	lstatSync,
	mkdtempSync,
	readFileSync,
	readlinkSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const upstreamDir = dirname(
	createRequire(
		createRequire(import.meta.url).resolve("electron-builder"),
	).resolve("app-builder-lib/templates/linux/after-install.tpl"),
);

const REPLACED_UPSTREAM_LINES: Record<string, string[]> = {
	"after-install.tpl": [
		"    # Remove previous link if it doesn't use update-alternatives",
		"    if [ -L '/usr/bin/${executable}' -a -e '/usr/bin/${executable}' -a \"`readlink '/usr/bin/${executable}'`\" != '/etc/alternatives/${executable}' ]; then",
		"        rm -f '/usr/bin/${executable}'",
		"    update-alternatives --install '/usr/bin/${executable}' '${executable}' '/opt/${sanitizedProductName}/${executable}' 100 || ln -sf '/opt/${sanitizedProductName}/${executable}' '/usr/bin/${executable}'",
		"    ln -sf '/opt/${sanitizedProductName}/${executable}' '/usr/bin/${executable}'",
		"if apparmor_status --enabled > /dev/null 2>&1; then",
		"  APPARMOR_PROFILE_TARGET='/etc/apparmor.d/${executable}'",
	],
	"after-remove.tpl": [
		"if type update-alternatives >/dev/null 2>&1; then",
		"    update-alternatives --remove '${executable}' '/usr/bin/${executable}'",
		"else",
		"APPARMOR_PROFILE_DEST='/etc/apparmor.d/${executable}'",
		'if [ -f "$APPARMOR_PROFILE_DEST" ]; then',
	],
};

function upstreamLinesMissingFrom(ours: string[], upstream: string[]) {
	const missing: string[] = [];
	let next = 0;
	for (const line of upstream) {
		const found = ours.indexOf(line, next);
		if (found === -1) missing.push(line);
		else next = found + 1;
	}
	return missing;
}

describe("deb maintainer scripts", () => {
	for (const [name, replaced] of Object.entries(REPLACED_UPSTREAM_LINES)) {
		it(`${name} differs from electron-builder's only where we changed it`, () => {
			const upstream = readFileSync(join(upstreamDir, name), "utf8");
			const ours = readFileSync(join(import.meta.dir, name), "utf8");
			const missing = upstreamLinesMissingFrom(
				ours.split("\n"),
				upstream.split("\n"),
			);
			if (missing.join("\n") !== replaced.join("\n")) {
				throw new Error(
					`apps/desktop/linux/${name} no longer matches electron-builder's copy outside REPLACED_UPSTREAM_LINES. Merge ${join(upstreamDir, name)} into it, then update REPLACED_UPSTREAM_LINES.\nUpstream lines missing from ours:\n${missing.join("\n")}`,
				);
			}
			expect(missing).toEqual(replaced);
		});
	}
});

describe.skipIf(process.platform !== "linux")("deb launcher ownership", () => {
	let dir: string;
	let launcher: string;
	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), "desktop-launcher-"));
		launcher = join(dir, "paradev-canary-desktop");
	});
	afterEach(() => rmSync(dir, { recursive: true, force: true }));

	function runCompatibilityBlock(action: "install" | "remove") {
		const template = readFileSync(
			join(import.meta.dir, `after-${action}.tpl`),
			"utf8",
		);
		const block = template.split(
			action === "install"
				? "\n# Check if user namespaces"
				: "\nAPPARMOR_PROFILE_DEST=",
		)[0];
		if (
			!block?.includes(`update-alternatives --${action}`) ||
			block === template
		)
			throw new Error("Missing compatibility command block");
		const script = block
			.replaceAll("/usr/bin/", "./")
			.replaceAll("${sanitizedProductName}", "Superset Canary")
			.replaceAll("${executable}", "superset-canary");
		const run = Bun.spawnSync(
			[
				"bash",
				"-c",
				`function update-alternatives() { [[ "$*" != *superset-canary* ]] || exit 1; }\n${script}`,
				"maintainer",
				action,
			],
			{ cwd: dir, env: { DPKG_MAINTSCRIPT_PACKAGE: "paradev-canary" } },
		);
		expect(run.exitCode).toBe(0);
	}

	it("preserves unrelated symlinks on install and removal", () => {
		const command = join(dir, "superset-canary");
		symlinkSync("/usr/bin/true", command);
		symlinkSync("/opt/company/cli", join(dir, "superset"));
		runCompatibilityBlock("install");
		runCompatibilityBlock("remove");
		expect(readlinkSync(command)).toBe("/usr/bin/true");
		expect(readlinkSync(join(dir, "superset"))).toBe("/opt/company/cli");
	});

	it("releases the old direct Canary fallback for Stable", () => {
		const legacy = join(dir, "superset");
		symlinkSync("/opt/Superset Canary/superset", legacy);
		symlinkSync("/usr/bin/true", join(dir, "superset-canary"));
		runCompatibilityBlock("install");
		expect(lstatSync(legacy, { throwIfNoEntry: false })).toBeUndefined();
	});

	it("keeps alternatives, launcher and profile on postrm upgrade", () => {
		const template = readFileSync(
			join(import.meta.dir, "after-remove.tpl"),
			"utf8",
		)
			.replaceAll("/usr/bin/", "./")
			.replaceAll("/etc/apparmor.d/", "./")
			.replaceAll("${sanitizedProductName}", "Superset Canary")
			.replaceAll("${executable}", "superset-canary");
		const profile = join(dir, "paradev-canary");
		writeFileSync(profile, "profile");
		symlinkSync("/opt/Superset Canary/superset-canary", launcher);
		const run = Bun.spawnSync(
			[
				"bash",
				"-c",
				`function update-alternatives() { exit 1; }\n${template}`,
				"postrm",
				"upgrade",
			],
			{
				cwd: dir,
				env: { DPKG_MAINTSCRIPT_PACKAGE: "paradev-canary" },
			},
		);
		expect(run.exitCode).toBe(0);
		expect(readlinkSync(launcher)).toBe("/opt/Superset Canary/superset-canary");
		expect(readFileSync(profile, "utf8")).toBe("profile");
	});

	function runLauncherBlock(action: "install" | "remove") {
		const template = readFileSync(
			join(import.meta.dir, `after-${action}.tpl`),
			"utf8",
		);
		const block = template
			.split('if [ -n "$DPKG_MAINTSCRIPT_PACKAGE" ]; then\n')[1]
			?.split("\nfi")[0];
		if (!block?.includes('launcher="/usr/bin/'))
			throw new Error("Missing launcher block");
		const script = block
			.replaceAll("/usr/bin/", "./")
			.replaceAll("${sanitizedProductName}", "Superset Canary")
			.replaceAll("${executable}", "superset-canary");
		return Bun.spawnSync(["bash", "-c", script], {
			cwd: dir,
			env: { DPKG_MAINTSCRIPT_PACKAGE: "paradev-canary" },
		}).exitCode;
	}

	it("installs and removes its own link", () => {
		expect(runLauncherBlock("install")).toBe(0);
		expect(readlinkSync(launcher)).toBe("/opt/Superset Canary/superset-canary");
		expect(runLauncherBlock("remove")).toBe(0);
		expect(lstatSync(launcher, { throwIfNoEntry: false })).toBeUndefined();
	});

	it("migrates and reinstalls the legacy Canary link", () => {
		symlinkSync("/opt/Superset Canary/superset", launcher);
		expect(runLauncherBlock("install")).toBe(0);
		expect(runLauncherBlock("install")).toBe(0);
		expect(readlinkSync(launcher)).toBe("/opt/Superset Canary/superset-canary");
	});

	it("leaves an unrelated file untouched during install and removal", () => {
		writeFileSync(launcher, "existing command");
		expect(runLauncherBlock("install")).not.toBe(0);
		expect(runLauncherBlock("remove")).toBe(0);
		expect(readFileSync(launcher, "utf8")).toBe("existing command");
	});

	it("preserves a broken symlink owned by another program", () => {
		symlinkSync("/opt/other/program", launcher);
		expect(runLauncherBlock("install")).not.toBe(0);
		expect(runLauncherBlock("remove")).toBe(0);
		expect(readlinkSync(launcher)).toBe("/opt/other/program");
	});
});
