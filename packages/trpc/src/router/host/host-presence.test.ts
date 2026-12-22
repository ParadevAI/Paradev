import { describe, expect, it } from "bun:test";
import { buildHostRoutingKey } from "@superset/shared/host-routing";
import { withPresence } from "./host-presence";

const org = "11111111-1111-4111-8111-111111111111";
const rows = [
	{ organizationId: org, machineId: "up" },
	{ organizationId: org, machineId: "down" },
];

describe("withPresence", () => {
	it("leaves online null without reading presence when the caller asks for rows only", async () => {
		expect(await withPresence(rows, null)).toEqual([
			{ organizationId: org, machineId: "up", online: null },
			{ organizationId: org, machineId: "down", online: null },
		]);
	});

	it("marks a host offline when the relay omits it or does not answer", async () => {
		const answered = await withPresence(rows, async (keys) => {
			expect(keys).toEqual([
				buildHostRoutingKey(org, "up"),
				buildHostRoutingKey(org, "down"),
			]);
			return { [buildHostRoutingKey(org, "up")]: { online: true } };
		});
		expect(answered.map((row) => row.online)).toEqual([true, false]);

		const failed = await withPresence(rows, async () => null);
		expect(failed.map((row) => row.online)).toEqual([false, false]);
	});
});
