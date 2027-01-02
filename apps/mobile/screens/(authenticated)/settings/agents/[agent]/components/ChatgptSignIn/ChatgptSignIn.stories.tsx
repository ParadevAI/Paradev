import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { ChatgptSignIn } from "./ChatgptSignIn";

const meta = {
	title: "settings/ChatgptSignIn",
	component: ChatgptSignIn,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-5">
				<Story />
			</View>
		),
	],
	args: {
		userCode: null,
		starting: false,
		failure: null,
		onStart: action("start"),
		onOpenSignInPage: action("open sign-in page"),
	},
} satisfies Meta<typeof ChatgptSignIn>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Start: Story = {};
export const GettingCode: Story = { args: { starting: true } };
export const WaitingForApproval: Story = { args: { userCode: "ABCD-12345" } };
export const Expired: Story = {
	args: { failure: "The code expired. Start again." },
};
