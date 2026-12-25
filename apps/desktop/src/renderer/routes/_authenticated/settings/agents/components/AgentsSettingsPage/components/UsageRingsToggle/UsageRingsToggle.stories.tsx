import type { Meta, StoryObj } from "@storybook/react-vite";
import { DEFAULT_RAIL_USAGE, useSettings } from "renderer/stores/settings";
import { UsageRingsToggle } from "./UsageRingsToggle";

const meta = {
	component: UsageRingsToggle,
	beforeEach: () => {
		const { showRailUsage, railUsage } = useSettings.getState();
		useSettings.setState({
			showRailUsage: true,
			railUsage: DEFAULT_RAIL_USAGE,
		});
		return () => useSettings.setState({ showRailUsage, railUsage });
	},
	decorators: [
		(Story) => (
			<div data-testid="toggle">
				<Story />
			</div>
		),
	],
	args: {
		hostUrl: null,
		accounts: [],
		loading: false,
		hideEmails: false,
	},
} satisfies Meta<typeof UsageRingsToggle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
