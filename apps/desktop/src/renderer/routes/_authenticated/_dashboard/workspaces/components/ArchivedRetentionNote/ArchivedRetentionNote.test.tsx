import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";
import { ArchivedRetentionNote } from "./ArchivedRetentionNote";

function archived(
	hostType: AccessibleV2Workspace["hostType"],
	archiveReason: AccessibleV2Workspace["archiveReason"],
): AccessibleV2Workspace {
	return { hostType, archiveReason } as AccessibleV2Workspace;
}

describe("ArchivedRetentionNote", () => {
	test("shows for a local workspace the user archived", () => {
		expect(
			renderToStaticMarkup(
				<ArchivedRetentionNote
					workspaces={[archived("local-device", "user")]}
				/>,
			),
		).toContain("Deleted 15 days after archiving");
	});

	test("names local workspaces when cloud archives share the section", () => {
		expect(
			renderToStaticMarkup(
				<ArchivedRetentionNote
					workspaces={[
						archived("local-device", "user"),
						archived("cloud", "user"),
					]}
				/>,
			),
		).toContain(
			"Workspaces on your devices are deleted 15 days after archiving",
		);
	});

	test("stays hidden for cloud archives and deleted workspaces", () => {
		expect(
			renderToStaticMarkup(
				<ArchivedRetentionNote
					workspaces={[
						archived("cloud", "user"),
						archived("local-device", "deleted"),
					]}
				/>,
			),
		).toBe("");
	});
});
