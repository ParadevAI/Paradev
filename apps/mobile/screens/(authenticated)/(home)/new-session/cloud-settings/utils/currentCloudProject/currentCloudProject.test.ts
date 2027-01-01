import { describe, expect, test } from "bun:test";
import { NO_PROJECT_KEY } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";
import { currentCloudProject } from "./currentCloudProject";

const projectIds = [null, "acme/relay-api", "acme/web"];

describe("currentCloudProject", () => {
	test("follows the saved pick when the sheet opened before the projects loaded", () => {
		expect(
			currentCloudProject({ projectIds, saved: "acme/web", openedWith: null }),
		).toBe("acme/web");
	});

	test("a saved pick of no project is a pick", () => {
		expect(
			currentCloudProject({
				projectIds,
				saved: NO_PROJECT_KEY,
				openedWith: "acme/web",
			}),
		).toBeNull();
	});

	test("keeps the composer's project without a saved pick that still exists", () => {
		for (const saved of [undefined, "acme/deleted"]) {
			expect(
				currentCloudProject({
					projectIds,
					saved,
					openedWith: "acme/relay-api",
				}),
			).toBe("acme/relay-api");
		}
	});
});
