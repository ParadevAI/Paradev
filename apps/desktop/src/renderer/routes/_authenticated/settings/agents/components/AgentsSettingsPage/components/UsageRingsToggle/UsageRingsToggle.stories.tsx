import type { Meta, StoryObj } from "@storybook/react-vite";
import { UsageRingsToggle } from "./UsageRingsToggle";

const meta = {
	component: UsageRingsToggle,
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
