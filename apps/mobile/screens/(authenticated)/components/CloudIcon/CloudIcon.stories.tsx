import type { Meta, StoryObj } from "@storybook/react-native";
import { Icon } from "@/components/ui/icon";
import { CloudIcon } from "./CloudIcon";

const meta = {
	title: "shared/CloudIcon",
	args: { className: "text-muted-foreground size-3.5" },
	render: ({ className }) => (
		<Icon as={CloudIcon} className={className} strokeWidth={2} />
	),
} satisfies Meta<{ className: string }>;

export default meta;

type Story = StoryObj<typeof meta>;

/** As the scope bar draws it beside a cloud workspace. */
export const Default: Story = {};

export const Large: Story = { args: { className: "text-foreground size-8" } };
