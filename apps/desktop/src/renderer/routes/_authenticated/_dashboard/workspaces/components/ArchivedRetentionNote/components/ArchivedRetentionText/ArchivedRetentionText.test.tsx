import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";
import { ArchivedRetentionText } from "./ArchivedRetentionText";

function archived(
	hostType: AccessibleV2Workspace["hostType"],
	archiveReason: AccessibleV2Workspace["archiveReason"],
): AccessibleV2Workspace {
	return { hostType, archiveReason } as AccessibleV2Workspace;
}

function render(
	workspaces: AccessibleV2Workspace[],
	retentionDays: number | null,
) {
	return renderToStaticMarkup(
		<ArchivedRetentionText
			workspaces={workspaces}
			retentionDays={retentionDays}
		/>,
	);
}

describe("ArchivedRetentionText", () => {
	test("shows this device's retention for a workspace the user archived", () => {
		expect(render([archived("local-device", "user")], 3)).toContain(
			"Deleted 3 days after archiving",
		);
		expect(render([archived("local-device", "user")], 1)).toContain(
			"Deleted 1 day after archiving",
		);
		expect(render([archived("local-device", "user")], 0)).toContain(
			"Deleted a minute after archiving",
		);
	});

	test("names local workspaces when cloud archives share the section", () => {
		expect(
			render([archived("local-device", "user"), archived("cloud", "user")], 7),
		).toContain(
			"Workspaces on your devices are deleted 7 days after archiving",
		);
	});

	test("uses neutral wording when another device's archives are listed", () => {
		expect(
			render(
				[archived("local-device", "user"), archived("remote-device", "user")],
				3,
			),
		).toContain(
			"Workspaces on your devices are deleted some time after archiving",
		);
	});

	test("stays hidden for cloud archives and deleted workspaces", () => {
		expect(
			render(
				[archived("cloud", "user"), archived("local-device", "deleted")],
				3,
			),
		).toBe("");
	});
});
