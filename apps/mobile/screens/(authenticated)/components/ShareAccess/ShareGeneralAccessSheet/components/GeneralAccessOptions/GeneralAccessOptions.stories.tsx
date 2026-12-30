import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { generalAccess, PAGE_ROLES } from "../../../fixtures";
import { GeneralAccessOptions } from "./GeneralAccessOptions";

const meta = {
	title: "shared/GeneralAccessOptions",
	component: GeneralAccessOptions,
	parameters: { ownsScroll: true },
	args: {
		mode: "who",
		general: generalAccess("org", "comment"),
		roles: PAGE_ROLES,
		onChooseWho: action("choose who"),
		onChooseLevel: action("choose level"),
	},
} satisfies Meta<typeof GeneralAccessOptions>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Who: Story = {};

export const Level: Story = { args: { mode: "level" } };
