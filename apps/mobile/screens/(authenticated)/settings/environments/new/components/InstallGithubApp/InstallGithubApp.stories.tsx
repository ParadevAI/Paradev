import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { InstallGithubApp } from "./InstallGithubApp";

const meta = {
	title: "settings/InstallGithubApp",
	component: InstallGithubApp,
	parameters: { fullBleed: true },
	args: {
		canInstall: true,
		inPlan: true,
		isBusy: false,
		isChecking: false,
		onInstall: action("install"),
		onCheckAgain: action("check again"),
	},
} satisfies Meta<typeof InstallGithubApp>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Admin: Story = {};

export const Member: Story = { args: { canInstall: false } };

export const NotInPlan: Story = { args: { inPlan: false } };
