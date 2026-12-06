import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { ReplyBar } from "./ReplyBar";

const submit = async (body: string) => {
	action("submit")(body);
};

const meta = {
	title: "pages/ReplyBar",
	component: ReplyBar,
	parameters: { fullBleed: true },
	args: { pending: false, onSubmit: submit },
} satisfies Meta<typeof ReplyBar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
