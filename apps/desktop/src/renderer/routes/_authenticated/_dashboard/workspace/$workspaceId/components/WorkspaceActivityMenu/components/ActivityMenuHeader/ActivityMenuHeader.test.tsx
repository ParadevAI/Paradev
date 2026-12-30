import { afterEach, describe, expect, mock, test } from "bun:test";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { cleanup, fireEvent, render, screen } = await import(
	"@testing-library/react"
);
const { ActivityMenuHeader } = await import("./ActivityMenuHeader");

afterEach(cleanup);

describe("ActivityMenuHeader", () => {
	test("hides the card from a visible button, with no menu when there is nothing to ship", () => {
		const onHide = mock(() => {});
		render(
			<ActivityMenuHeader
				title="my-workspace"
				variant="docked"
				onHide={onHide}
			/>,
		);

		expect(
			screen.queryByRole("button", { name: "Workspace activity actions" }),
		).toBeNull();
		fireEvent.click(
			screen.getByRole("button", { name: "Hide workspace activity" }),
		);

		expect(onHide).toHaveBeenCalledTimes(1);
	});
});
