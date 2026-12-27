import { describe, expect, it } from "bun:test";
import { ACP_HARNESSES } from "@superset/host-service/acp-catalogue";
import { RUNTIME_PACKAGES } from "./runtime-packages";

describe("RUNTIME_PACKAGES", () => {
	it("ships the adapter of every ACP harness the host-service spawns", () => {
		const adapters = Object.values(ACP_HARNESSES).flatMap((harness) =>
			harness.adapter ? [harness.adapter] : [],
		);
		expect(adapters).toContain("@agentclientprotocol/codex-acp");
		expect(RUNTIME_PACKAGES).toEqual(expect.arrayContaining(adapters));
	});
});
