import type { Meta, StoryObj } from "@storybook/react-vite";
import { AppStoreQr } from "./AppStoreQr";

const meta = {
	title: "App Store QR",
	component: AppStoreQr,
	args: { className: "size-40 rounded-lg", label: "Download the iOS app" },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof AppStoreQr>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Decorative: Story = { args: { label: undefined } };

export const Small: Story = { args: { className: "size-20 rounded-md" } };

export const InInstallCard: Story = {
	args: { label: undefined, className: "size-28 rounded-md" },
	render: (args) => (
		<div className="flex w-96 items-center gap-4 rounded-xl border p-4">
			<AppStoreQr {...args} />
			<div className="space-y-1">
				<p className="text-sm font-medium">Get the mobile app</p>
				<p className="text-sm text-muted-foreground">
					Scan the code with your iPhone to follow your agents and answer their
					questions.
				</p>
			</div>
		</div>
	),
};
