import { expect, test } from "bun:test";
import { previousGoldenToDelete } from "./previousGoldenToDelete";

test("keeps a previous golden that an environment build made, and deletes one it did not", () => {
	const builds = new Set(["envb-1"]);
	expect(
		previousGoldenToDelete(
			{ sourceKind: "fork", sourceRef: "envb-1" },
			"env-internal-2",
			builds,
		),
	).toBeNull();
	expect(
		previousGoldenToDelete(
			{ sourceKind: "fork", sourceRef: "env-internal-1" },
			"env-internal-2",
			builds,
		),
	).toBe("env-internal-1");
});
