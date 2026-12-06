import { describe, expect, test } from "bun:test";
import { initI18n } from "@superset/i18n";
import { removeLabel } from "./removeLabel";

initI18n();

describe("removeLabel", () => {
	test("names the file", () => {
		expect(removeLabel("schema.sql")).toBe("Remove schema.sql");
	});

	test("an image with no name is still named", () => {
		expect(removeLabel(undefined)).toBe("Remove image");
		expect(removeLabel("")).toBe("Remove image");
	});
});
