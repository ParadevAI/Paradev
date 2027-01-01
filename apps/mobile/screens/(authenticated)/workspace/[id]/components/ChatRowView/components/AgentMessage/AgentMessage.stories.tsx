import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { AgentMessage } from "./AgentMessage";

const SHORT_REPLY =
	"The list now skips archived workspaces. I changed one call in `workspace.ts` and the tests pass.";

const MARKDOWN_REPLY = `## What changed

- \`listWorkspaces\` takes an \`archived\` flag and filters on \`deletedAt\`.
- The mobile and desktop callers pass \`archived: false\`.

\`\`\`ts
return listWorkspaces(ctx.principal.userId, { archived: false });
\`\`\`

> The archived list still uses the old query, so nothing moves there.

| File | Lines |
| --- | --- |
| workspace.ts | +4 −1 |
| workspace.test.ts | +28 |`;

const PARTIAL_REPLY = `The list now skips archived workspaces. The change is one call:

\`\`\`ts
return listWorkspaces(ctx.principal.userId, {
	archived:`;

const meta = {
	title: "workspace/AgentMessage",
	component: AgentMessage,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: {
		text: SHORT_REPLY,
		streaming: false,
	},
} satisfies Meta<typeof AgentMessage>;

export default meta;

type Story = StoryObj<typeof meta>;

/** A read-only view offers copy but no branching. */
export const Default: Story = {};

export const WithBranch: Story = {
	render: (args) => <AgentMessage {...args} onBranch={action("branch")} />,
};

export const Markdown: Story = {
	args: {
		text: MARKDOWN_REPLY,
	},
	render: (args) => <AgentMessage {...args} onBranch={action("branch")} />,
};

/** Text is still arriving and stops inside an open code block. */
export const Streaming: Story = {
	args: { text: PARTIAL_REPLY, streaming: true },
};
