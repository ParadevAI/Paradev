import { describe, expect, test } from "bun:test";
import { withoutDesktopParams } from "./withoutDesktopParams";

describe("withoutDesktopParams", () => {
	test("drops the desktop return params so a reload does not reopen the app", () => {
		expect(
			withoutDesktopParams({
				pathname: "/settings/billing",
				search:
					"?success=true&desktop_protocol=paradev&desktop_organization=o&desktop_plan=p",
			}),
		).toBe("/settings/billing?success=true");
		expect(
			withoutDesktopParams({
				pathname: "/settings/billing",
				search: "?canceled=true&desktop_protocol=paradev",
			}),
		).toBe("/settings/billing?canceled=true");
		expect(
			withoutDesktopParams({ pathname: "/settings/billing", search: "" }),
		).toBe("/settings/billing");
	});
});
