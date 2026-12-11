import type { Meta, StoryObj } from "@storybook/react-vite";
import { withAppTheme } from "../../../../utils/chatStoryKit";
import { LinkUnfurlIcon } from "./LinkUnfurlIcon";

const meta = {
	component: LinkUnfurlIcon,
	decorators: [
		(Story) => (
			<span className="font-sans text-sm">
				<Story />
				REL-482
			</span>
		),
		withAppTheme,
	],
	args: { icon: { kind: "plugin", name: "linear" } },
} satisfies Meta<typeof LinkUnfurlIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Plugin: Story = {};

export const GithubPlugin: Story = {
	args: { icon: { kind: "plugin", name: "github" } },
};

export const UnknownPlugin: Story = {
	args: { icon: { kind: "plugin", name: "not-a-real-plugin" } },
};

export const File: Story = {
	args: { icon: { kind: "file", fileName: "reconnect.ts" } },
};

export const Environment: Story = {
	args: { icon: { kind: "environment" } },
};
