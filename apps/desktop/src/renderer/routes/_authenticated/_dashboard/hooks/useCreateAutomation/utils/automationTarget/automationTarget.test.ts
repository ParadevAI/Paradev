import { describe, expect, it } from "bun:test";
import { CLOUD_HOST_ID } from "@superset/shared/host-routing";
import { automationTarget } from "./automationTarget";

describe("automationTarget", () => {
	it("targets this device when no host is named, or it is this device", () => {
		const local = { isRemote: false, targetHostId: "me", v2ProjectId: "p1" };
		expect(
			automationTarget({ host: undefined, machineId: "me", projectId: "p1" }),
		).toEqual(local);
		expect(
			automationTarget({
				host: { id: "me" },
				machineId: "me",
				projectId: "p1",
			}),
		).toEqual(local);
	});

	it("targets another device with the project", () => {
		expect(
			automationTarget({
				host: { id: "other" },
				machineId: "me",
				projectId: "p1",
			}),
		).toEqual({ isRemote: true, targetHostId: "other", v2ProjectId: "p1" });
	});

	it("targets the cloud with its environment and no project", () => {
		expect(
			automationTarget({
				host: { id: CLOUD_HOST_ID, environmentId: "env" },
				machineId: "me",
				projectId: "p1",
			}),
		).toEqual({
			isRemote: true,
			targetHostId: CLOUD_HOST_ID,
			environmentId: "env",
		});
	});
});
