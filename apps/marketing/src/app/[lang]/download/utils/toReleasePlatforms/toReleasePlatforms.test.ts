import { describe, expect, test } from "bun:test";
import {
	classifyAsset,
	linuxArm64AppImageUrl,
	toReleasePlatforms,
} from "./toReleasePlatforms";

// Verbatim asset list from the desktop-v1.25.1 release.
const REAL_ASSETS = [
	"latest-linux.yml",
	"latest-mac.yml",
	"Superset-1.25.1-arm64-mac.zip",
	"Superset-1.25.1-arm64.dmg",
	"Superset-1.25.1-mac.zip",
	"superset-1.25.1-x86_64.AppImage",
	"Superset-1.25.1.dmg",
	"Superset-arm64-mac.zip",
	"Superset-arm64.dmg",
	"Superset-x64-mac.zip",
	"Superset-x64.dmg",
	"Superset-x86_64.AppImage",
].map((name) => ({
	name,
	size: 100,
	browser_download_url: `https://example.test/${name}`,
}));

describe("classifyAsset", () => {
	test("labels the mac disk images by architecture", () => {
		expect(classifyAsset("Superset-1.25.1-arm64.dmg", "1.25.1")).toMatchObject({
			os: "macOS",
			key: "mac-arm64",
			label: "Mac (Apple Silicon)",
		});
		expect(classifyAsset("Superset-1.25.1.dmg", "1.25.1")).toMatchObject({
			os: "macOS",
			key: "mac-x64",
			label: "Mac (Intel)",
		});
	});

	test("labels the linux AppImage", () => {
		expect(
			classifyAsset("superset-1.25.1-x86_64.AppImage", "1.25.1"),
		).toMatchObject({
			os: "Linux",
			key: "linux-appimage-x64",
			label: "Linux AppImage (x64)",
		});
	});

	test("drops update manifests", () => {
		expect(classifyAsset("latest-mac.yml", "1.25.1")).toBeNull();
	});

	// The -mac.zip archives exist for electron-updater, not for people.
	test("drops the updater zip archives", () => {
		expect(classifyAsset("Superset-1.25.1-arm64-mac.zip", "1.25.1")).toBeNull();
		expect(classifyAsset("Superset-1.25.1-mac.zip", "1.25.1")).toBeNull();
	});

	// The unversioned aliases point at the same files as the versioned assets;
	// keeping them would list every download twice.
	test("drops the unversioned latest aliases", () => {
		expect(classifyAsset("Superset-arm64.dmg", "1.25.1")).toBeNull();
		expect(classifyAsset("Superset-x86_64.AppImage", "1.25.1")).toBeNull();
	});
});

test("the ARM64 default keeps its filename across updates while the catalog links to the version", () => {
	const assets = ["paradev-2.0.1-arm64.AppImage", "Paradev-arm64.AppImage"].map(
		(name) => ({
			name,
			size: 100,
			browser_download_url: `https://example.test/${name}`,
		}),
	);
	expect(linuxArm64AppImageUrl({ prerelease: false, assets })).toBe(
		"https://example.test/Paradev-arm64.AppImage",
	);
	expect(
		toReleasePlatforms(assets, "2.0.1")[0]?.assets.map((asset) => asset.url),
	).toEqual(["https://example.test/paradev-2.0.1-arm64.AppImage"]);
	expect(linuxArm64AppImageUrl({ prerelease: true, assets })).toBeUndefined();
	expect(
		linuxArm64AppImageUrl({ prerelease: false, assets: assets.slice(0, 1) }),
	).toBeUndefined();
});

describe("toReleasePlatforms", () => {
	test("lists both Linux architectures and excludes aliases, signatures and standalone Arch packages", () => {
		const names = ["Paradev-arm64.AppImage", "paradev-2.0.1-arm64.rpm.sig"];
		for (const extension of ["AppImage", "deb", "rpm", "pkg.tar.zst"]) {
			for (const arch of ["x86_64", "aarch64"]) {
				names.push(`paradev-2.0.1-${arch}.${extension}`);
			}
		}
		const [linux] = toReleasePlatforms(
			names.map((name) => ({ name, size: 1, browser_download_url: name })),
			"2.0.1",
		);
		expect(linux?.assets.map((asset) => asset.key)).toEqual([
			"linux-appimage-arm64",
			"linux-appimage-x64",
			"linux-deb-arm64",
			"linux-deb-x64",
			"linux-rpm-arm64",
			"linux-rpm-x64",
		]);
	});

	test("groups a real release into macOS then Linux, no duplicates", () => {
		const platforms = toReleasePlatforms(REAL_ASSETS, "1.25.1");

		expect(platforms.map((platform) => platform.os)).toEqual([
			"macOS",
			"Linux",
		]);
		expect(platforms[0]?.assets.map((asset) => asset.label)).toEqual([
			"Mac (Apple Silicon)",
			"Mac (Intel)",
		]);
		expect(platforms[1]?.assets.map((asset) => asset.label)).toEqual([
			"Linux AppImage (x64)",
		]);
	});

	// The spec block and download button look assets up by key, so the keys are
	// contract, not decoration.
	test("gives every asset a stable key", () => {
		const platforms = toReleasePlatforms(REAL_ASSETS, "1.25.1");
		expect(platforms.flatMap((p) => p.assets.map((a) => a.key))).toEqual([
			"mac-arm64",
			"mac-x64",
			"linux-appimage-x64",
		]);
	});

	test("omits a platform with no shipped artifact", () => {
		const platforms = toReleasePlatforms(REAL_ASSETS, "1.25.1");
		expect(platforms.some((platform) => platform.os === "Windows")).toBe(false);
	});

	test("picks up windows and deb artifacts once they ship", () => {
		const platforms = toReleasePlatforms(
			[
				{
					name: "Superset-2.0.0-x64.exe",
					size: 1,
					browser_download_url: "https://example.test/exe",
				},
				{
					name: "superset-2.0.0-arm64.deb",
					size: 1,
					browser_download_url: "https://example.test/deb",
				},
			],
			"2.0.0",
		);

		expect(platforms.map((platform) => platform.os)).toEqual([
			"Windows",
			"Linux",
		]);
		expect(platforms[0]?.assets[0]?.label).toBe("Windows (x64)");
		expect(platforms[1]?.assets[0]?.label).toBe("Linux .deb (arm64)");
	});
});
