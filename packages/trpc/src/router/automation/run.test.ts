import { describe, expect, test } from "bun:test";
import { userError } from "../../i18n-error";
import { HostTimeoutError, RelayDispatchError } from "./relay-client";
import { classifyDispatchError, describeError } from "./run";

describe("classifyDispatchError", () => {
	test("maps both cloud billing refusals to cloud_usage_limit_reached", () => {
		for (const refusal of ["cloudNeedsPaidPlan", "usageLimitReached"]) {
			expect(
				classifyDispatchError(
					userError({
						code: "FORBIDDEN",
						message: refusal,
						i18nKey: `serverError.cloudWorkspace.${refusal}`,
					}),
				),
			).toBe("cloud_usage_limit_reached");
		}
	});

	test("gives a silent host its own code and keeps the procedure in the detail", () => {
		const timeout = new HostTimeoutError("workspaces.create", 90_000);

		expect(classifyDispatchError(timeout)).toBe("host_timeout");
		expect(describeError(timeout, "dispatch")).toBe(
			"dispatch: workspaces.create: no response within 90s",
		);
	});

	test("reads the relay's answers for a silent or disconnected host", () => {
		expect(
			classifyDispatchError(
				new RelayDispatchError("workspaces.create: Request timed out", 502, ""),
			),
		).toBe("host_timeout");
		expect(
			classifyDispatchError(
				new RelayDispatchError(
					"workspaces.create: Host is not online",
					503,
					"",
				),
			),
		).toBe("host_offline");
	});
});
