import { describe, expect, test } from "bun:test";
import { initI18n } from "@superset/i18n";
import { removeLabel } from "./removeLabel";

initI18n();

describe("removeLabel", () => {
	test("names the attachment", () => {
		expect(removeLabel({ kind: "file", name: "schema.sql" })).toBe(
			"Remove schema.sql",
		);
	});

	test("an attachment with no name is still named", () => {
		expect(removeLabel({ kind: "image" })).toBe("Remove image");
		expect(removeLabel({ kind: "image", name: "" })).toBe("Remove image");
		expect(removeLabel({ kind: "file" })).toBe("Remove attachment");
	});
});
