import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { ComposerCard } from "../ComposerCard";
import { QuickReplies } from "../QuickReplies";
import { CommentComposer } from "./CommentComposer";

const submit = async (body: string) => {
	action("submit")(body);
};

const meta = {
	title: "pages/CommentComposer",
	component: CommentComposer,
	parameters: { fullBleed: true },
	args: {
		placeholder: "Write a comment",
		pending: false,
		onSubmit: submit,
	},
	render: (args) => (
		<View className="mx-3">
			<ComposerCard>
				<CommentComposer {...args} />
			</ComposerCard>
		</View>
	),
} satisfies Meta<typeof CommentComposer>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Empty, so the send button is off until something is typed. */
export const Empty: Story = {};

/** The new-comment sheet: quick replies beside the send button. */
export const WithQuickReplies: Story = {
	args: {
		actions: ({ hasDraft }) => (
			<QuickReplies
				disabled={hasDraft}
				onPreset={action("preset")}
				onQuick={action("quick reply")}
			/>
		),
	},
};
