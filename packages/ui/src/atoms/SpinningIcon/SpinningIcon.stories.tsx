import type { Meta, StoryObj } from "@storybook/react-vite";
import { Loader2Icon, LoaderIcon, RefreshCwIcon } from "lucide-react";
import { LuLoaderCircle } from "react-icons/lu";
import { SpinningIcon } from "./SpinningIcon";

const meta = {
	title: "Atoms/SpinningIcon",
	component: SpinningIcon,
	args: { icon: Loader2Icon, className: "size-4 animate-spin" },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof SpinningIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Labelled: Story = {
	args: { "aria-label": "Syncing the pull request" },
};

export const Large: Story = { args: { className: "size-10 animate-spin" } };

export const Colored: Story = {
	args: { className: "size-6 animate-spin text-emerald-500" },
};

export const ThinStroke: Story = {
	args: { className: "size-10 animate-spin", strokeWidth: 1 },
};

export const OtherIcon: Story = {
	args: { icon: RefreshCwIcon, className: "size-5 animate-spin" },
};

export const ReactIconsIcon: Story = {
	args: { className: "size-5 animate-spin" },
	render: (args) => <SpinningIcon {...args} icon={LuLoaderCircle} />,
};

export const IntrinsicSize: Story = {
	args: { icon: LoaderIcon, className: "animate-spin" },
};

export const InMenuRow: Story = {
	render: (args) => (
		<div className="flex w-64 items-center gap-2 rounded-md border px-3 py-2 text-sm">
			<SpinningIcon {...args} />
			Running checks on #4821
		</div>
	),
};
