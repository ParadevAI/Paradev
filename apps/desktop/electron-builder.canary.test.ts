import { expect, test } from "bun:test";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AfterPackContext } from "electron-builder";
import stable from "./electron-builder";
import canary from "./electron-builder.canary";

test("Linux Canary owns distinct launcher and icon paths from stable", () => {
	const linux = canary.linux;
	expect(linux?.executableName).toBe("superset-canary");
	expect(linux?.executableName).not.toBe(stable.linux?.executableName);
	expect(linux?.desktop?.entry?.StartupWMClass).toBe("superset-canary");
	expect(canary.extraMetadata?.desktopName).toBe(
		process.platform === "linux" ? "superset-canary.desktop" : undefined,
	);
});

test("deb actions bypass CLI aliases while AppImage actions remain portable", () => {
	for (const config of [stable, canary]) {
		const deb = config.deb;
		const image = config.linux;
		expect(deb?.desktop?.entry).toEqual(image?.desktop?.entry);
		expect(deb?.desktop?.desktopActions?.["new-window"].Exec).toBe(
			`/usr/bin/${deb?.packageName}-desktop --new-window`,
		);
		expect(image?.desktop?.desktopActions?.["new-window"].Exec).toBe(
			`${image?.executableName} --new-window`,
		);
	}
});

test("old deb updaters can still relaunch Canary at the original path", async () => {
	const appOutDir = mkdtempSync(join(tmpdir(), "canary-upgrade-"));
	try {
		const binary = join(appOutDir, "superset-canary");
		writeFileSync(binary, "", { mode: 0o755 });
		if (typeof canary.afterPack !== "function")
			throw new Error("Missing afterPack hook");
		await canary.afterPack({
			appOutDir,
			electronPlatformName: "linux",
		} as AfterPackContext);
		expect(realpathSync(join(appOutDir, "superset"))).toBe(
			realpathSync(binary),
		);
	} finally {
		rmSync(appOutDir, { recursive: true, force: true });
	}
});
