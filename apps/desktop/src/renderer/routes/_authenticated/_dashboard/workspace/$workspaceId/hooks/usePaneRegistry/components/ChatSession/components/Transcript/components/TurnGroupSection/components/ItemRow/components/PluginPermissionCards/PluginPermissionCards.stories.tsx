import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { PluginPermissionFailuresProvider } from "../../../../../../providers/PluginPermissionFailuresProvider";
import { TranscriptPluginsProvider } from "../../../../../../providers/TranscriptPluginsProvider";
import { PluginPermissionCards } from "./PluginPermissionCards";

const failures = ["work", "personal", "old"].map((connectionId) => ({
	server: "linear",
	connectionId,
	grantedAt: 1,
	failedAt: 2,
	scopes: ["read"],
	refused: false,
	recovered: connectionId === "old",
	resumed: false,
}));
const meta = {
	component: PluginPermissionCards,
	args: { itemId: "task", latest: true },
	decorators: [
		(Story) => (
			<TranscriptPluginsProvider value={[]} access="owner">
				<PluginPermissionFailuresProvider value={new Map([["task", failures]])}>
					<Story />
				</PluginPermissionFailuresProvider>
			</TranscriptPluginsProvider>
		),
	],
} satisfies Meta<typeof PluginPermissionCards>;
export default meta;
export const SeveralAccounts: StoryObj<typeof meta> = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getAllByText(/Ask the workspace owner/)).toHaveLength(
			1,
		);
		await expect(canvas.queryByRole("button")).toBeNull();
	},
};
