import { z } from "zod";
import { defineOperation } from "../../operation";
import { hostIdInput } from "../shared-inputs";
import { explainAgent } from "./explain-agent";
import { agentTerminalInput, agentWorkspaceInput } from "./inputs";

export const agentsExplain = defineOperation({
	name: "agents_explain",
	cli: ["agents", "explain"],
	title: "Explain agent state",
	description:
		"Explain why an agent shows as starting, working, blocked, idle or exited: returns the `state`, a `headline`, the evidence it rests on (`because`: the last hook event, how the session ended, whether a process runs in the shell) and `details` such as running subagents and queued prompts. Use it when agents_wait or the workspace shows a state that looks wrong, e.g. an agent stuck at working.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		hostId: hostIdInput,
		workspaceId: agentWorkspaceInput,
		terminalId: agentTerminalInput,
	}),
	async run(input, ctx) {
		const client = await ctx.workspaceHost(input.workspaceId, input.hostId);
		const ref = {
			workspaceId: input.workspaceId,
			terminalId: input.terminalId,
		};
		const [live, { sessions }, processRunning] = await Promise.all([
			client.terminalAgents.listByWorkspace.query({
				workspaceId: input.workspaceId,
			}),
			client.terminal.list.query({ workspaceId: input.workspaceId }),
			client.terminal.hasRunningProcess
				.query(ref)
				.then((result) => result.running)
				.catch(() => null),
		]);
		// The live row carries subagents and queued prompts; the saved row from
		// `terminalAgents.get` is only needed for a session that has ended.
		const binding =
			live.find((row) => row.terminalId === input.terminalId) ??
			(await client.terminalAgents.get.query(ref).catch((error: unknown) => {
				if (
					error instanceof Error &&
					/No procedure found on path "?terminalAgents\.get/.test(error.message)
				) {
					return null;
				}
				throw error;
			}));
		const explanation = explainAgent({
			binding,
			terminalAlive: sessions.some(
				(session) => session.terminalId === input.terminalId,
			),
			processRunning,
			now: Date.now(),
		});
		return {
			terminalId: input.terminalId,
			...explanation,
			lastEventType: binding?.lastEventType ?? null,
			lastEventAt: binding?.lastEventAt ?? null,
		};
	},
	summary: (output) =>
		[output.headline, `Why: ${output.because}.`, ...output.details].join("\n"),
});
