import { expect, test } from "bun:test";
import type { NewChatTarget } from "../../useNewChatTargets";
import { pickDefaultTarget } from "./pickDefaultTarget";

const target = (projectId: string | null): NewChatTarget => ({
	key: `${projectId}:laptop`,
	kind: "host",
	projectId,
	projectName: projectId ?? "No project",
	projectIconUrl: null,
	machineId: "laptop",
	hostName: "laptop",
	hostUrl: "",
});
const none = target(null);
const billing = target("billing");
const api = target("api");

test("the project of the place's most recently updated workspace", () => {
	expect(
		pickDefaultTarget({
			targets: [none, api, billing],
			workspaces: [
				{ placeId: "laptop", projectId: "api", updatedAt: new Date(1) },
				{ placeId: "studio", projectId: "billing", updatedAt: new Date(3) },
				{ placeId: "laptop", projectId: "billing", updatedAt: new Date(2) },
			],
		}),
	).toBe(billing);
});

test("the first row when no workspace names a project of the place", () => {
	expect(pickDefaultTarget({ targets: [none, api], workspaces: [] })).toBe(
		none,
	);
});
