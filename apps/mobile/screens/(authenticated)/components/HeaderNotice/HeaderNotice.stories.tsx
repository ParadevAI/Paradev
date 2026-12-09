import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { HeaderNotice } from "./HeaderNotice";

const meta = {
	title: "shared/HeaderNotice",
	component: HeaderNotice,
	args: {
		text: "Link copied",
		visibleFor: 60 * 60 * 1000,
		onHidden: action("hidden"),
	},
} satisfies Meta<typeof HeaderNotice>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LongText: Story = {
	args: { text: "Workspace archived. Its branch stays on GitHub." },
};
