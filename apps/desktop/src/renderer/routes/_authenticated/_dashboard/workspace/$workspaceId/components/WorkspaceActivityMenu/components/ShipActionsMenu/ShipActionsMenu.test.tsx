import { afterEach, describe, expect, mock, test } from "bun:test";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { cleanup, fireEvent, render, screen, waitFor } = await import(
	"@testing-library/react"
);
const { ShipActionsMenu } = await import("./ShipActionsMenu");

afterEach(cleanup);

describe("ShipActionsMenu", () => {
	test.each([
		["Create PR", "pr"],
		["Create draft PR", "draft-pr"],
	])("%s opens the matching form", async (name, choice) => {
		const onOpenView = mock(() => {});
		render(
			<ShipActionsMenu
				canCommit={false}
				canPush={false}
				canCreatePr
				hasCommitsAhead
				isBusy={false}
				onOpenView={onOpenView}
				onPush={() => {}}
				onNoCommitsAhead={() => {}}
			/>,
		);

		fireEvent.pointerDown(
			screen.getByRole("button", { name: "More actions" }),
			{ button: 0, ctrlKey: false },
		);
		fireEvent.click(await screen.findByRole("menuitem", { name }));

		await waitFor(() => expect(onOpenView).toHaveBeenCalledWith(choice));
	});
});
