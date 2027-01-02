import type { Meta, StoryObj } from "@storybook/react-native";
import { API_KEY_PROVIDERS } from "@superset/shared/agent-credentials";
import { View } from "react-native";
import { action } from "storybook/actions";
import { CredentialForm } from "./CredentialForm";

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
		apiKey: API_KEY_PROVIDERS.claude,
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
