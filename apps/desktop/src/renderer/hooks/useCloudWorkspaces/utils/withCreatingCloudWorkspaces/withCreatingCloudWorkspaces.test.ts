import { expect, test } from "bun:test";
import { withCreatingCloudWorkspaces } from "./withCreatingCloudWorkspaces";

const ORGANIZATION_ID = "org-1";
const creating = [
	{
		input: {
			id: "ws-new",
			organizationId: ORGANIZATION_ID,
			environmentId: "env-1",
			typedPrompt: "Fix the build",
		},
		submittedAt: 0,
	},
];

test("a create still in flight stays listed through a poll that does not have it yet, and gives way to the row once listed", () => {
	const polled = withCreatingCloudWorkspaces([], creating, ORGANIZATION_ID);
	expect(
		polled?.map(({ id, status, prompt }) => ({ id, status, prompt })),
	).toEqual([
		{ id: "ws-new", status: "provisioning", prompt: "Fix the build" },
	]);

	const listed = [
		{ ...(polled?.[0] as NonNullable<typeof polled>[number]), name: "Server" },
	];
	expect(withCreatingCloudWorkspaces(listed, creating, ORGANIZATION_ID)).toBe(
		listed,
	);
	expect(withCreatingCloudWorkspaces([], creating, "org-2")).toEqual([]);
});
