import { expect, test } from "bun:test";
import { cloudSettingsControl } from "./cloudSettingsControl";

test.each([
	[
		{ branch: "main", sizeName: "Medium", changed: false },
		"Cloud settings: branch main, size Medium",
	],
	[
		{ branch: "feat/login", sizeName: "Medium", changed: true },
		"Cloud settings: branch feat/login, size Medium, changed",
	],
	[
		{ branch: "main", sizeName: null, changed: false },
		"Cloud settings: branch main",
	],
	[{ branch: null, sizeName: "Medium", changed: false }, "Cloud settings"],
])("%o", (values, label) => {
	expect(cloudSettingsControl(values)).toEqual({
		changed: values.changed,
		label,
	});
});
