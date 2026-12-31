import type { AvailableCommand } from "@superset/chat/protocol";
import type { PromptInputCommand } from "@superset/chat-ui/PromptInput";
import { foldLegacyPluginCommands } from "@superset/shared/slash-commands";
import { commandChip, isSigilSkill } from "../commandChip";

const HIDDEN_AGENT_COMMANDS: ReadonlySet<string> = new Set(["rewind"]);

/**
 * The agent's own slash commands, in the shape the composer's menu takes.
 * Selecting one inserts a chip that serializes back to `/name`, or `$name` for
 * an agent whose skills carry that sigil, so the agent receives what it
 * advertised. Such an agent's other commands only run at the message start.
 */
function toMenuCommands(
	commands: AvailableCommand[],
	groups: { commands: string; mcp: string },
): PromptInputCommand[] {
	const sigilSkills = commands.some((command) => isSigilSkill(command.name));
	return foldLegacyPluginCommands(commands).map(
		({ command, legacyAliases }) => ({
			id: command.name,
			title: isSigilSkill(command.name) ? command.name : `/${command.name}`,
			...(legacyAliases.length > 0 ? { searchAliases: legacyAliases } : {}),
			...(command.hint ? { hint: command.hint } : {}),
			description: command.description ?? "",
			group: command.category === "mcp" ? groups.mcp : groups.commands,
			inline: !sigilSkills || isSigilSkill(command.name),
			onSelect: (ctx) => {
				ctx.insertChip(commandChip(command.name, command.description));
			},
		}),
	);
}

/** The composer's menu: the app's commands, then the agent's that the app does not replace. */
export function composerMenuCommands(
	app: {
		commands: PromptInputCommand[];
		hiddenAgentNames: ReadonlySet<string>;
	},
	agent: AvailableCommand[],
	groups: { commands: string; mcp: string },
): PromptInputCommand[] {
	return [
		...app.commands,
		...toMenuCommands(
			agent.filter(
				(command) =>
					!app.hiddenAgentNames.has(command.name) &&
					!HIDDEN_AGENT_COMMANDS.has(command.name),
			),
			groups,
		),
	];
}
