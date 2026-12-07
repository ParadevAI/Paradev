import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent } from "storybook/test";
import { PageLink } from "./PageLink";

const meta = {
	title: "Page link",
	component: PageLink,
	args: { children: <a href="#invoices">Invoices</a> },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof PageLink>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const ExternalLink: Story = {
	args: {
		children: (
			<a href="#docs" target="_blank" rel="noreferrer">
				Documentation
			</a>
		),
	},
};

export const InSectionHeader: Story = {
	render: (args) => (
		<div className="flex w-[32rem] items-center justify-between border-b pb-3">
			<div>
				<h2 className="text-sm font-medium">Cloud usage</h2>
				<p className="text-sm text-muted-foreground">
					42.5 GB-hours used in this period
				</p>
			</div>
			<PageLink {...args} />
		</div>
	),
	args: { children: <a href="#usage">Usage</a> },
};

export const Focused: Story = {
	play: async () => {
		await userEvent.tab();
	},
};
