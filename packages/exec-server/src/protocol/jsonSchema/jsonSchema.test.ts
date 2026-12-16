import { describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import checkedIn from "../exec-v1.schema.json";
import { PROTOCOL_VERSION } from "../protocol";
import { buildJsonSchema } from "./jsonSchema";

// A released version never changes. A schema change needs a new
// PROTOCOL_VERSION and a new line here.
const PINNED_SCHEMA_SHA256: Record<string, string> = {
	"exec/v1": "aa1e836d19b6c9158becccf8226f7f701857a80027cdd37c09712b775818c3ce",
};

describe("exec JSON Schema", () => {
	it("matches the checked-in file (run bun run generate:schema)", () => {
		expect(buildJsonSchema()).toEqual(checkedIn as never);
	});

	it("does not change without a new protocol version", () => {
		const hash = createHash("sha256")
			.update(JSON.stringify(buildJsonSchema()))
			.digest("hex");
		expect(hash).toBe(PINNED_SCHEMA_SHA256[PROTOCOL_VERSION] ?? "unpinned");
	});
});
