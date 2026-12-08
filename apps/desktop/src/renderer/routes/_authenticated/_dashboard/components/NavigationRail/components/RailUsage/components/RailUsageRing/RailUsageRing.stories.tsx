import type { Meta, StoryObj } from "@storybook/react-vite";
import { useThemeStore } from "renderer/stores/theme";
import { darkTheme } from "shared/themes";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { RailUsageRing } from "./RailUsageRing";

useThemeStore.setState({ activeTheme: darkTheme });

const window = {
	id: "monthly",
	label: "Monthly",
	usedPercent: 35,
	resetsAt: new Date(Date.now() + 23 * 24 * 60 * 60_000),
	spentUsd: 7,
	limitUsd: 20,
};

const meta = {
	title: "NavigationRail/RailUsageRing",
	component: RailUsageRing,
	args: {
		onOpen: fn(),
		entry: {
			account: {
				agent: "pdev",
				accountKey: "pdev",
				email: null,
				label: null,
				plan: null,
				windows: [window],
			},
			rings: [window],
		},
	},
	decorators: [
		(Story) => (
			<div className="flex h-40 items-end p-4">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof RailUsageRing>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Pdev: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.hover(within(canvasElement).getByRole("button"));
		const page = within(canvasElement.ownerDocument.body);
		const label = await page.findByText("Monthly");
		await waitFor(() => expect(label).toBeVisible());
	},
};
