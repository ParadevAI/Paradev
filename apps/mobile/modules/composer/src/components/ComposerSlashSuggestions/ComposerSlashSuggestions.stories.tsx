import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import type { ComposerSlashCommand } from "../../Composer.types";
import { ComposerSlashSuggestions } from "./ComposerSlashSuggestions";

const COMMANDS: ComposerSlashCommand[] = [
	{
		id: "review",
		name: "review",
		descriptionText: "Review the current branch against main",
		trigger: "/",
	},
	{
		id: "create-pr",
		name: "create-pr",
		descriptionText: "Review the diff against AGENTS.md, then open a PR",
		trigger: "/",
	},
	{ id: "compact", name: "compact", trigger: "/", isBuiltin: true },
	{
		id: "db-migrations",
		name: "db-migrations",
		descriptionText: "Create a Drizzle migration on a fresh Neon branch",
		trigger: "$",
	},
];

const meta = {
	title: "modules/ComposerSlashSuggestions",
	component: ComposerSlashSuggestions,
	parameters: { fullBleed: true },
	args: { commands: COMMANDS, onSelect: action("select") },
	render: (args) => (
		<View className="px-3">
			<ComposerSlashSuggestions {...args} />
		</View>
	),
} satisfies Meta<typeof ComposerSlashSuggestions>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const OneMatch: Story = { args: { commands: [COMMANDS[0]] } };

export const LongNames: Story = {
	args: {
		commands: [
			{
				id: "new-sdk-app",
				name: "agent-sdk-dev:new-sdk-app",
				descriptionText:
					"Create and set up a new Claude Agent SDK application with TypeScript, tests and a starter tool",
				argumentHint: "<project-name>",
				trigger: "/",
			},
			{
				id: "verify-sandbox-asleep",
				name: "verify-sandbox-asleep",
				descriptionText:
					"Model-check the cloud workspace sleep state machine with TLA+",
				trigger: "$",
			},
		],
	},
};

/** More matches than the room above the composer: the panel shrinks and scrolls. */
export const Overflowing: Story = {
	args: {
		commands: [
			...COMMANDS,
			{
				id: "release",
				name: "release",
				descriptionText: "Recommend the next desktop version",
				trigger: "$",
			},
			{
				id: "simplify",
				name: "simplify",
				descriptionText: "Clean up the changed code without changing behavior",
				trigger: "/",
			},
		],
	},
	render: (args) => (
		<View className="max-h-56 px-3">
			<ComposerSlashSuggestions {...args} />
		</View>
	),
};
