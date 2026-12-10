import { describe, expect, test } from "bun:test";
import { ToolError } from "../../../errors";
import { environmentLimitHint } from "./environment-limit-hint";

function apiError(i18nKey: string) {
	return Object.assign(
		new Error("Your organization has reached its environment limit (3)."),
		{
			data: { code: "FORBIDDEN", i18nKey },
		},
	);
}

describe("environmentLimitHint", () => {
	test("adds the archive command to the limit refusal", () => {
		try {
			environmentLimitHint(apiError("serverError.environment.limitReached"));
		} catch (error) {
			expect(error).toBeInstanceOf(ToolError);
			expect((error as ToolError).message).toContain("environment limit (3)");
			expect((error as ToolError).hint).toContain(
				"paradev environments archive",
			);
			return;
		}
		throw new Error("expected a throw");
	});

	test("passes any other error through unchanged", () => {
		const other = apiError("serverError.environment.environmentNotFound");
		expect(() => environmentLimitHint(other)).toThrow(other);
	});
});
