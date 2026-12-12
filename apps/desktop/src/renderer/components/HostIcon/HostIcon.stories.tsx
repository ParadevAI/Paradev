import type { Meta, StoryObj } from "@storybook/react-vite";
import { HOST_ICON_NAMES } from "@superset/shared/host-appearance";
import { HostIcon } from "./HostIcon";

const meta = {
	component: HostIcon,
	args: { icon: "monitor", hostName: "Home Lenovo", className: "size-6" },
} satisfies Meta<typeof HostIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { icon: null } };
export const Colored: Story = { args: { icon: "server", color: "#3b82f6" } };
export const Initials: Story = { args: { icon: "prefix", color: "#22c55e" } };
export const Offline: Story = {
	args: { icon: "laptop", color: "#f97316", offline: true },
};

export const EveryIcon: Story = {
	render: (args) => (
		<div className="flex items-center gap-3 text-muted-foreground">
			{HOST_ICON_NAMES.map((icon) => (
				<HostIcon key={icon} {...args} icon={icon} />
			))}
		</div>
	),
};
