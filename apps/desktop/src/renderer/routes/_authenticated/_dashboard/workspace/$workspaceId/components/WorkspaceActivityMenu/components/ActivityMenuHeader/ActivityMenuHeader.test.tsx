import { afterEach, describe, expect, mock, test } from "bun:test";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { cleanup, fireEvent, render, screen, waitFor } = await import(
	"@testing-library/react"
);
const { ActivityMenuHeader } = await import("./ActivityMenuHeader");

afterEach(cleanup);

describe("ActivityMenuHeader", () => {
	test("hides the card from its menu when there is nothing to ship", async () => {
		const onHide = mock(() => {});
		render(<ActivityMenuHeader title="my-workspace" onHide={onHide} />);

		const trigger = screen.getByRole("button", {
			name: "Workspace activity actions",
		});
		fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
		fireEvent.click(
			await screen.findByRole("menuitem", { name: "Hide workspace activity" }),
		);

		await waitFor(() => expect(onHide).toHaveBeenCalledTimes(1));
	});
});
