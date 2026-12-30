import { describe, expect, it } from "bun:test";
import { fromBootstrap } from "@superset/chats-sync";
import { apiDev, bootstrap } from "@superset/chats-sync/test-fixtures";
import { devShowsWork } from "./devShowsWork";

const state = fromBootstrap(
	bootstrap({
		devs: [
			apiDev({ id: "mine", ownerUserId: "u1" }),
			apiDev({ id: "theirs", ownerUserId: "u2" }),
			apiDev({ id: "shared", ownerUserId: null }),
		],
	}),
);

describe("devShowsWork", () => {
	it("shows what a Dev does to its owner only, and only with the debug view on", () => {
		expect(devShowsWork(state, true, "mine")).toBe(true);
		expect(devShowsWork(state, false, "mine")).toBe(false);
		expect(devShowsWork(state, true, "theirs")).toBe(false);
		expect(devShowsWork(state, true, "shared")).toBe(false);
		expect(devShowsWork(null, true, "mine")).toBe(false);
	});
});
