import { expect, test } from "bun:test";
import { sendReadiness } from "./sendReadiness";

const cloud = (environments: { isLoading: boolean; isLoadingError: boolean }) =>
	sendReadiness({ hasTarget: true, targetsResolving: false, environments });

test("a Cloud send waits for the environments instead of reporting there are none", () => {
	expect(cloud({ isLoading: true, isLoadingError: false })).toBe("waiting");
});

test("a Cloud send says the environments failed when they could not be read", () => {
	expect(cloud({ isLoading: false, isLoadingError: true })).toBe(
		"environmentsFailed",
	);
	expect(cloud({ isLoading: false, isLoadingError: false })).toBe("ready");
});

test("a host send does not wait for Cloud's environments", () => {
	expect(
		sendReadiness({
			hasTarget: true,
			targetsResolving: false,
			environments: null,
		}),
	).toBe("ready");
	expect(
		sendReadiness({
			hasTarget: false,
			targetsResolving: true,
			environments: null,
		}),
	).toBe("waiting");
});
