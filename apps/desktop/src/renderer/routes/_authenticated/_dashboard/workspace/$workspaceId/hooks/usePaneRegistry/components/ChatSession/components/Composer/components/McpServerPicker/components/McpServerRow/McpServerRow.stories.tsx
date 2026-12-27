import type { Meta, StoryObj } from "@storybook/react-vite";
import type { McpServerEntry } from "@superset/shared/mcp-servers";
import { Command, CommandList } from "@superset/ui/command";
import { expect, fn, userEvent, within } from "storybook/test";
import type { McpPickerPlugin } from "../../../../utils/mcpPickerPlugins";
import { McpServerRow } from "./McpServerRow";

const SERVER: McpServerEntry = {
	name: "linear-oauth",
	agent: "claude",
	scope: "user",
	transport: "http",
	url: "https://mcp.linear.app/mcp",
	configPath: "/Users/ada/.claude.json",
	state: "available",
};

const EXA: McpPickerPlugin = {
	name: "exa",
	displayName: "Exa",
	servers: ["exa"],
	urls: [],
	connector: null,
	connected: false,
	installed: false,
};

const BASE = { key: "row", name: SERVER.name, plugin: null, server: SERVER };

const meta = {
	component: McpServerRow,
	args: { onSelect: fn(), row: { ...BASE, kind: "available" } },
	decorators: [
		(Story) => (
			<Command className="h-auto w-[480px] rounded-2xl" shouldFilter={false}>
				<CommandList className="p-1">
					<Story />
				</CommandList>
			</Command>
		),
	],
} satisfies Meta<typeof McpServerRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Available: Story = {};

export const NeedsSignIn: Story = {
	args: { row: { ...BASE, kind: "action", action: "sign-in" } },
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("option", { name: /Sign in/ }),
		);
		await expect(args.onSelect).toHaveBeenCalledTimes(1);
	},
};

export const PluginToInstall: Story = {
	args: {
		row: {
			key: "plugin:exa:exa",
			name: "exa",
			plugin: EXA,
			server: null,
			kind: "action",
			action: "install",
		},
	},
};

export const Disabled: Story = {
	args: { row: { ...BASE, kind: "unavailable", reason: "disabled" } },
};
