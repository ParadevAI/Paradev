import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import { expect, userEvent, within } from "storybook/test";
import { AskOnlyPill } from "./AskOnlyPill";

const meta = { component: AskOnlyPill } satisfies Meta<typeof AskOnlyPill>;
export default meta;
type Story = StoryObj<typeof meta>;

export const SaysWhyTheModeIsFixed: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.hover(
			within(canvasElement).getByRole("button", {
				name: i18n._(msg({ message: "Ask-only" })),
			}),
		);
		await expect(
			await within(document.body).findByRole("tooltip"),
		).toHaveTextContent(
			i18n._(
				msg({
					message:
						"A side chat stays ask-only. Use the main chat to make changes.",
				}),
			),
		);
	},
};

export const IconOnly: Story = { args: { iconOnly: true } };
