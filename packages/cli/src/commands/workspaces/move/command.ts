import { boolean, CLIError, positional, string } from "@superset/cli-framework";
import { MACHINE_SIZES } from "@superset/shared/billing";
import { getHostId } from "@superset/shared/host-info";
import { CLOUD_HOST_ID } from "@superset/shared/host-routing";
import { readPublicEnv } from "@superset/shared/public-env";
import {
	assertMoveRequest,
	workspacesMove,
} from "@superset/tools/operations/workspaces/move";
import { command } from "../../../lib/command";
import { confirmMove } from "../../../lib/confirm-move";
import { resolveHostFilter } from "../../../lib/host-target";
import { shellQuote } from "../../../lib/shell-quote";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

const FROM_DESKTOP_HINT =
	"Move a cloud workspace to a computer from the desktop app";

export default command({
	description:
		"Move (teleport) a workspace from a computer to the cloud or to another of your computers. Its work, uncommitted changes included, is pushed to a new branch on its GitHub remote; a new workspace starts from that branch at the destination, and each Claude chat continues there. Agents that are working in its chats get two minutes to end their turn, then stop; a new message in a chat in that time cancels the move. Terminals and chats of other agents stay on the computer. A move to the cloud starts a cloud workspace, which bills until it is archived. Returns once the move is recorded: follow it with workspaces move-status",
	args: [
		positional("id").desc("Workspace ID (defaults to $SUPERSET_WORKSPACE_ID)"),
	],
	options: {
		to: string()
			.required()
			.desc(
				"Where it goes: `cloud`, or the ID of another of your computers (see: paradev hosts list)",
			),
		environment: string().desc(
			"Environment ID the new cloud workspace starts from (see: paradev environments list); required when several open the workspace's repository",
		),
		machineSize: string()
			.enum(...MACHINE_SIZES)
			.desc(
				"Machine size of the new cloud workspace. Omitted: the environment's size, else your organization's default",
			),
		name: string().desc(
			"Name of the new workspace (default: this workspace's name)",
		),
		host: string().desc("Computer the workspace is on (default: this machine)"),
		local: boolean().desc("The workspace is on this machine"),
		continue: boolean().desc(
			"Agents that are in a turn when the move starts go on with their work, at the destination or here when their chat does not move; without it the moved chats wait for your next message",
		),
		continueWith: string().desc(
			"What is left to do, as a note for the agents that go on; implies --continue",
		),
		yes: boolean().desc("Move without asking; required without a terminal"),
	},
	run: async ({ ctx, args, options }) => {
		const id = (args.id as string | undefined) ?? readPublicEnv("WORKSPACE_ID");
		if (!id) {
			throw new CLIError(
				"No workspace id",
				"Pass an id or run inside a workspace where $SUPERSET_WORKSPACE_ID is set",
			);
		}
		const flags = {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		};
		const hostId = resolveHostFilter(flags) ?? getHostId();
		if (!flags.host && readPublicEnv("SANDBOX_WORKSPACE_ID")) {
			throw new CLIError(
				"A cloud workspace does not move from the CLI",
				FROM_DESKTOP_HINT,
			);
		}
		const to = options.to.trim();
		assertMoveRequest({
			hostId,
			to,
			environment: options.environment ?? undefined,
			machineSize: options.machineSize ?? undefined,
		});
		const toCloud = to.toLowerCase() === CLOUD_HOST_ID;
		const continueWith = options.continueWith?.trim() || undefined;
		const continues = Boolean(options.continue || continueWith);
		await confirmMove({
			consequence: `Moving workspace ${id} to ${
				toCloud ? "the cloud" : `host ${to}`
			} stops the agents that work in its chats${
				continues ? ", which go on at the destination," : ""
			} and pushes its work, uncommitted changes included, to a new branch on GitHub${
				toCloud ? ". The new cloud workspace bills until it is archived" : ""
			}`,
			yes: options.yes,
			rerun: [
				`paradev workspaces move ${id} --to ${to}`,
				...(options.environment
					? [`--environment ${options.environment}`]
					: []),
				...(options.machineSize
					? [`--machine-size ${options.machineSize}`]
					: []),
				...(options.name ? [`--name ${shellQuote(options.name)}`] : []),
				...(flags.host ? [`--host ${flags.host}`] : []),
				...(continueWith
					? [`--continue-with ${shellQuote(continueWith)}`]
					: continues
						? ["--continue"]
						: []),
			].join(" "),
		});
		return runOperation(
			workspacesMove,
			{
				id,
				hostId,
				to,
				environment: options.environment ?? undefined,
				machineSize: options.machineSize ?? undefined,
				name: options.name ?? undefined,
				continue: continues || undefined,
				continueWith,
				confirm: true,
			},
			createCliToolContext(ctx, flags),
		);
	},
});
