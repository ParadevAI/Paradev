import { describe, expect, test } from "bun:test";
import fingerprintConfig from "./fingerprint.config.js";

const expoConfigSource = { type: "contents", id: "expoConfig" } as const;
const hook = (
	source: Parameters<typeof fingerprintConfig.fileHookTransform>[0],
	chunk: string,
) => fingerprintConfig.fileHookTransform(source, chunk, true, "utf8");

describe("the runtime fingerprint ignores the home-screen name", () => {
	const withoutName = JSON.stringify({
		ios: { infoPlist: { NSSupportsLiveActivities: true } },
		name: "Paradev",
	});

	test("an expo config with a display name hashes like one without it", () => {
		const withName = JSON.stringify({
			ios: {
				infoPlist: {
					CFBundleDisplayName: "Other Name",
					NSSupportsLiveActivities: true,
				},
			},
			name: "Paradev",
		});
		expect(hook(expoConfigSource, withName)).toBe(withoutName);
	});

	test("an expo config without a display name is left as it is", () => {
		expect(hook(expoConfigSource, withoutName)).toBe(withoutName);
	});

	test("the Android label hashes the same whatever it says", () => {
		const labelled = (label: string) =>
			JSON.stringify({
				plugins: [["withAndroidLabel", { label }], "expo-router"],
			});
		expect(hook(expoConfigSource, labelled("Other Name"))).toBe(
			hook(expoConfigSource, labelled("Paradev")),
		);
		expect(hook(expoConfigSource, labelled("Paradev"))).not.toContain(
			"Paradev",
		);
	});

	test("other sources are left as they are", () => {
		const chunk = '{"CFBundleDisplayName":"Other Name"}';
		expect(hook({ type: "file", filePath: "eas.json" }, chunk)).toBe(chunk);
	});

	test("the brand constants are not a fingerprint input", () => {
		expect(fingerprintConfig.ignorePaths).toContain(
			"../../packages/shared/src/brand.ts",
		);
	});
});

describe("the runtime fingerprint covers mobile's bun patches", () => {
	const patched = fingerprintConfig.extraSources.map(
		(source: { filePath: string }) => source.filePath,
	);

	test("a native patch of a mobile dependency is a fingerprint input", () => {
		expect(patched).toContain(
			"../../patches/react-native-screens@4.30.1.patch",
		);
	});

	test("a patch that changes only JS of a mobile dependency is not", () => {
		expect(patched).not.toContain(
			"../../patches/@xterm%2Fxterm@6.1.0-beta.315.patch",
		);
	});

	test("a patch of a package mobile does not use is not", () => {
		expect(patched).not.toContain("../../patches/node-pty@1.2.0-beta.14.patch");
	});
});
