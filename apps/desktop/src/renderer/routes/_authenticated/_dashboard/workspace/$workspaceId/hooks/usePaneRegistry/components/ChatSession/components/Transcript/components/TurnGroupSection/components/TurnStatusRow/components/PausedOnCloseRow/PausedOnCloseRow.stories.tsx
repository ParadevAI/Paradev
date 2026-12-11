import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { TurnFailureActionsProvider } from "../../../../../../../../providers/TurnFailureActionsProvider";
import { PausedOnCloseRow } from "./PausedOnCloseRow";

const continueTask = fn();

function withActions(blocked: boolean) {
	return (Story: () => React.JSX.Element) => (
		<TurnFailureActionsProvider
			value={{
				blocked,
				continueTask,
				dismissed: new Set(),
				setDismissed: fn(),
			}}
		>
			<Story />
		</TurnFailureActionsProvider>
	);
}

const meta = {
	component: PausedOnCloseRow,
	args: { latest: true },
} satisfies Meta<typeof PausedOnCloseRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Resumable: Story = {
	decorators: [withActions(false)],
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Resume" }),
		);
		await expect(continueTask).toHaveBeenCalled();
	},
};

/** No Resume while a turn runs. */
export const Blocked: Story = { decorators: [withActions(true)] };

/** An older turn cannot be resumed. */
export const NotLatest: Story = {
	args: { latest: false },
	decorators: [withActions(false)],
};

/** A read-only transcript has no actions. */
export const ReadOnly: Story = {};
