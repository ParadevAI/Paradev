import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { TranscriptPluginsProvider } from "../../providers/TranscriptPluginsProvider";
import {
	DISABLED,
	EXPIRED_ACCOUNTS,
} from "../PluginConnectCard/components/PluginConnectCardView/fixtures";
import { ToolCallRow } from "../ToolCallRow";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
} from "../ToolCallRow/storyChecks";
import { PluginConnectPrompt } from "./PluginConnectPrompt";

const meta = {
	component: PluginConnectPrompt,
	decorators: [
		paneDecorator,
		(Story, { parameters }) => (
			<TranscriptPluginsProvider
				value={[]}
				access={parameters.access ?? "owner"}
				environmentConfig={parameters.environmentConfig}
			>
				<Story />
			</TranscriptPluginsProvider>
		),
	],
	parameters: { paneWidth: NARROW_PANE },
	args: {
		call: { server: "gmail", request: EXPIRED_ACCOUNTS },
		fallback: null,
		latest: true,
	},
} satisfies Meta<typeof PluginConnectPrompt>;
export default meta;
type Story = StoryObj<typeof meta>;

export const OwnerOnly: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText(/Ask the workspace owner/)).toBeVisible();
		await expect(canvas.queryByRole("button")).toBeNull();
		await expect(canvas.queryByRole("link")).toBeNull();
		await expect(canvas.queryByText(/maya@/)).toBeNull();
		await expectLaidOut(canvasElement);
	},
};
export const OwnerOnlyActivation: Story = {
	args: { call: { server: DISABLED.plugin, request: DISABLED } },
	play: OwnerOnly.play,
};
export const ResolvingOwner: Story = {
	parameters: { access: "pending" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByRole("button")).toBeNull();
		await expect(canvas.queryByRole("link")).toBeNull();
		await expect(canvas.queryByRole("region")).toBeNull();
	},
};

export const EnvironmentDenial: Story = {
	parameters: {
		access: "self",
		environmentConfig: '[mcp]\nallow = ["linear@superset"]',
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(/This environment blocks this plugin/),
		).toBeVisible();
		await expect(canvas.queryByRole("button")).toBeNull();
		await expect(canvas.queryByRole("link")).toBeNull();
	},
};

export const CustomAuthenticate: Story = {
	args: { call: { server: "local-tool", request: null } },
	render: (args) => (
		<PluginConnectPrompt
			{...args}
			fallback={
				<ToolCallRow
					item={{
						id: "custom-authenticate",
						kind: "tool_call",
						title: "local-tool: authenticate",
						toolName: "local-tool/authenticate",
						mcpServer: { name: "local-tool", tool: "authenticate" },
						toolKind: "other",
						status: "completed",
						startedAtMs: 1,
						content: [{ type: "text", text: "Local session ready" }],
					}}
				/>
			}
		/>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByRole("region")).toBeNull();
		await userEvent.click(canvas.getByRole("button", { name: /authenticate/ }));
		await expect(await canvas.findByText("Local session ready")).toBeVisible();
	},
};
export const CustomAuthenticateWhileLoading: Story = {
	...CustomAuthenticate,
	parameters: { access: "pending" },
};
