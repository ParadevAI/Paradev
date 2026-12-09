import { expect, test } from "bun:test";
import type { NewChatTarget } from "../../useNewChatTargets";
import { pickDefaultTarget } from "./pickDefaultTarget";

const target = (projectId: string, machineId: string): NewChatTarget => ({
	key: `${projectId}:${machineId}`,
	kind: machineId === "cloud" ? "cloud" : "host",
	projectId,
	projectName: projectId,
	projectIconUrl: null,
	machineId,
	hostName: machineId,
	hostUrl: "",
});
const laptop = target("billing", "laptop");
const cloud = target("cloud", "cloud");

test("no target while the chosen host has not listed its projects, then the chosen one", () => {
	const input = {
		persistedTargetKey: laptop.key,
		workspaces: [],
		hydrated: true,
	};
	expect(
		pickDefaultTarget({ ...input, targets: [cloud], listsPending: true }),
	).toBeNull();
	expect(
		pickDefaultTarget({
			...input,
			targets: [laptop, cloud],
			listsPending: false,
		}),
	).toBe(laptop);
});

test("without a persisted pick, the most recently updated workspace's target", () => {
	const recent = target("api", "laptop");
	expect(
		pickDefaultTarget({
			targets: [laptop, recent, cloud],
			persistedTargetKey: null,
			workspaces: [
				{ projectId: "billing", hostId: "laptop", updatedAt: new Date(1) },
				{ projectId: "api", hostId: "laptop", updatedAt: new Date(2) },
			],
			hydrated: true,
			listsPending: false,
		}),
	).toBe(recent);
});
