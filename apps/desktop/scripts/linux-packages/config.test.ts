import { describe, expect, test } from "bun:test";
import { packageConfig } from "./config";

describe("native Linux packages", () => {
	const stable = packageConfig("2.0.21", "amd64", "stage");
	const canary = packageConfig(
		"2.0.21-canary.20261220000001",
		"arm64",
		"stage",
	);

	test("canary builds upgrade in timestamp order within a separate package", () => {
		expect(stable.rpm.name).toBe("paradev");
		expect(stable.archlinux.name).toBe("paradev-bin");
		expect(stable.rpm.version).toBe("2.0.21");
		expect(canary.rpm.name).toBe("paradev-canary");
		expect(canary.archlinux.name).toBe("paradev-canary-bin");
		expect(canary.rpm.version).toBe("2.0.21.canary.20261220000001");
		expect(canary.archlinux.version).toBe(canary.rpm.version);
	});

	test("stable and canary install separate files and launch their own binaries", () => {
		const stableFiles = new Set(stable.rpm.contents.map(({ dst }) => dst));
		for (const { dst } of canary.rpm.contents) {
			expect(stableFiles.has(dst)).toBe(false);
		}
		for (const { rpm, desktop } of [stable, canary]) {
			const link = rpm.contents.find(({ type }) => type === "symlink");
			expect(link?.src).toBe(`/opt/${rpm.name}/superset`);
			expect(desktop).toContain(`Exec=${link?.dst} %U`);
			expect(desktop).toContain(`Exec=${link?.dst} --new-window`);
			expect(desktop).toContain("x-scheme-handler/paradev;");
			expect(desktop).toContain("x-scheme-handler/superset;");
		}
	});

	test("launchers and icons match the desktop IDs used by Electron", () => {
		for (const [config, id] of [
			[stable, "com.superset.desktop"],
			[canary, "com.superset.desktop.canary"],
		] as const) {
			expect(config.desktop).toContain(`StartupWMClass=${id}\n`);
			expect(config.desktop).toContain(`Icon=${id}\n`);
			const files = config.archlinux.contents.map(({ dst }) => dst);
			expect(files).toContain(`/usr/share/applications/${id}.desktop`);
			expect(files).toContain(
				`/usr/share/icons/hicolor/512x512/apps/${id}.png`,
			);
		}
	});

	test("unexpected release suffixes cannot overwrite stable packages", () => {
		expect(() => packageConfig("2.0.21-beta", "amd64", "stage")).toThrow();
	});
});
