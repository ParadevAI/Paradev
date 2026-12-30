import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { SIGN_IN_AGENTS } from "@/screens/(authenticated)/utils/signInAgents";
import { CredentialForm } from "./CredentialForm";

const [claude] = SIGN_IN_AGENTS;

const meta = {
	title: "settings/CredentialForm",
	component: CredentialForm,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-5">
				<Story />
			</View>
		),
	],
	args: {
		kind: "api_key",
		apiKey: claude?.apiKey ?? { placeholder: "", keysUrl: "" },
		saving: false,
		error: null,
		onSubmit: () => action("submit")(),
	},
} satisfies Meta<typeof CredentialForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const SetupToken: Story = { args: { kind: "subscription" } };
export const ApiKey: Story = {};
export const Saving: Story = { args: { saving: true } };
export const Refused: Story = {
	args: { error: "Anthropic rejected this API key." },
};
