// biome-ignore-all lint/suspicious/noTemplateCurlyInString: ${executable} and ${sanitizedProductName} are electron-builder template placeholders
import { describe, expect, it } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { debMaintainerScripts, debPackageOptions } from "./linux-deb-package";

const identity = {
	packageName: "paradev",
	legacyPackageName: "superset",
	launcherName: "paradev-desktop",
	installDirAlias: "Paradev",
};

describe("debMaintainerScripts", () => {
	it("moves the AppArmor profile off the path the legacy package purges", () => {
		const { afterInstall, afterRemove } = debMaintainerScripts(identity);
		for (const script of [afterInstall, afterRemove]) {
			expect(script).not.toContain("/etc/apparmor.d/${executable}");
			expect(script).toContain("/etc/apparmor.d/paradev'");
		}
	});

	it("keeps the upstream /usr/bin link and adds the launcher and /opt alias", () => {
		const { afterInstall, afterRemove } = debMaintainerScripts(identity);
		expect(afterInstall).toContain("update-alternatives --install");
		expect(afterInstall).toContain(
			"ln -sfn '/opt/${sanitizedProductName}/${executable}' '/usr/bin/paradev-desktop'",
		);
		expect(afterInstall).toContain(
			"ln -sfn '${sanitizedProductName}' '/opt/Paradev'",
		);
		expect(afterRemove).toContain("rm -f '/usr/bin/paradev-desktop'");
		expect(afterRemove).toContain("if [ -L '/opt/Paradev' ]");
	});

	it("fails when the upstream template no longer has the AppArmor path", () => {
		const dir = mkdtempSync(join(tmpdir(), "deb-templates-"));
		writeFileSync(join(dir, "after-install.tpl"), "#!/bin/bash\n");
		writeFileSync(join(dir, "after-remove.tpl"), "#!/bin/bash\n");
		expect(() => debMaintainerScripts(identity, dir)).toThrow(
			"after-install.tpl",
		);
	});
});

describe("debPackageOptions", () => {
	it("renames the package and replaces the legacy one", () => {
		const options = debPackageOptions(identity);
		expect(options.packageName).toBe("paradev");
		expect(options.fpm).toEqual([
			"--provides",
			"superset",
			"--conflicts",
			"superset",
			"--replaces",
			"superset",
		]);
		expect(readFileSync(options.afterInstall as string, "utf8")).toContain(
			"/usr/bin/paradev-desktop",
		);
	});
});
