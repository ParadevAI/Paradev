import { expect, test } from "bun:test";
import { pickDefaultPlace } from "./pickDefaultPlace";

const cloud = { id: "cloud", kind: "cloud" as const, isOnline: true };
const laptop = { id: "laptop", kind: "host" as const, isOnline: true };
const studio = { id: "studio", kind: "host" as const, isOnline: true };
const everywhere = new Set(["cloud", "laptop", "studio"]);

test("the place of the most recently updated workspace", () => {
	expect(
		pickDefaultPlace({
			places: [cloud, laptop, studio],
			inScope: everywhere,
			workspaces: [
				{ placeId: "laptop", updatedAt: new Date(1) },
				{ placeId: "cloud", updatedAt: new Date(2) },
			],
		}),
	).toBe(cloud);
});

test("without workspaces, an online machine before Cloud", () => {
	expect(
		pickDefaultPlace({
			places: [cloud, { ...laptop, isOnline: false }, studio],
			inScope: everywhere,
			workspaces: [],
		}),
	).toBe(studio);
});

test("a place outside Home's filter only when the filter has none usable", () => {
	const input = {
		places: [cloud, laptop],
		workspaces: [{ placeId: "laptop", updatedAt: new Date(1) }],
	};
	expect(pickDefaultPlace({ ...input, inScope: new Set(["cloud"]) })).toBe(
		cloud,
	);
	expect(pickDefaultPlace({ ...input, inScope: new Set(["gone"]) })).toBe(
		laptop,
	);
});
