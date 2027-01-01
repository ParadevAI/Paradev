import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { TurnScopeRow } from "./TurnScopeRow";

const meta = {
	title: "files-changed/TurnScopeRow",
	component: TurnScopeRow,
	args: { onShowAll: action("show all") },
} satisfies Meta<typeof TurnScopeRow>;

export default meta;

export const Default: StoryObj<typeof meta> = {};
