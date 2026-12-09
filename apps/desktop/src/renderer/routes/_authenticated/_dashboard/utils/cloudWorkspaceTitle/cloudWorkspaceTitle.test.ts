import { expect, test } from "bun:test";
import { CLOUD_WORKSPACE_FALLBACK_NAME } from "@superset/shared/cloud-workspace-status";
import { cloudWorkspaceTitle } from "./cloudWorkspaceTitle";

test("shows the prompt until the generated name replaces the placeholder", () => {
	const placeholder = {
		name: CLOUD_WORKSPACE_FALLBACK_NAME,
		prompt: "Say  hello\n",
	};
	expect(cloudWorkspaceTitle(placeholder)).toBe("Say hello");
	for (const prompt of [null, " \n "]) {
		expect(cloudWorkspaceTitle({ ...placeholder, prompt })).toBe(
			CLOUD_WORKSPACE_FALLBACK_NAME,
		);
	}
	expect(cloudWorkspaceTitle({ ...placeholder, name: "Hello Greeting" })).toBe(
		"Hello Greeting",
	);
});
