import { afterEach, describe, expect, test } from "bun:test";
import {
	deleteOrganizationCloudOrRefuse,
	setOrganizationCloudTeardown,
} from "./organization-cloud-teardown";

describe("deleteOrganizationCloudOrRefuse", () => {
	afterEach(() => setOrganizationCloudTeardown(null));

	test("refuses the delete when no teardown is registered", async () => {
		await expect(deleteOrganizationCloudOrRefuse("org-1")).rejects.toThrow(
			"cannot be deleted from this server",
		);
	});

	test("lets the delete go only once the teardown is done", async () => {
		let outcome: "done" | "queued" = "queued";
		const asked: string[] = [];
		setOrganizationCloudTeardown(async (organizationId) => {
			asked.push(organizationId);
			return outcome;
		});

		await expect(deleteOrganizationCloudOrRefuse("org-1")).rejects.toThrow(
			"still being deleted",
		);
		outcome = "done";
		await deleteOrganizationCloudOrRefuse("org-1");
		expect(asked).toEqual(["org-1", "org-1"]);
	});
});
