import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { fromAgentsRun } from "@superset/shared/agent-run-result";
import { z } from "zod";
import { resolveAgentSurface } from "../../agent-surface";
import { defineTool } from "../../define-tool";
import {
	workspaceLocationInput,
	workspaceServiceCall,
} from "../../workspace-service-target";

export function register(server: McpServer): void {
	defineTool(server, {
		name: "agents_create",
		title: "Launch agent",
		annotations: {
			readOnlyHint: false,
			destructiveHint: false,
			openWorldHint: true,
		},
		description:
			"Create (launch) an agent session inside an existing workspace on its host: runs the named agent preset (or HostAgentConfig instance) with the given prompt in a new session. It opens as a chat when the user's chat setting is on and the agent supports chat, and as a terminal otherwise. The result says which: `kind: chat` with the chat's `sessionId`, or `kind: terminal` with the terminal id as `sessionId`. A chat also returns `terminalId`, which terminals_read and terminals_send accept. Omit hostId for a cloud workspace; for a host workspace, use hosts_list / workspaces_list to find the hostId. Use this to start a second agent in a workspace that already exists; for create-and-spawn in a single call, pass `agents` to workspaces_create instead.",
		inputSchema: {
			...workspaceLocationInput,
			workspaceId: z
				.string()
				.uuid()
				.describe("Workspace UUID to run the agent in."),
			agent: z
				.string()
				.min(1)
				.describe(
					"Agent preset id (e.g. `claude`, `codex`, `superset`) or HostAgentConfig instance UUID.",
				),
			prompt: z
				.string()
				.optional()
				.describe(
					"Prompt sent to the agent. Required unless resumeSessionId is provided.",
				),
			model: z
				.string()
				.min(1)
				.optional()
				.describe(
					"Model for this launch. Supported values depend on the agent; omit to use its default.",
				),
			effort: z
				.string()
				.min(1)
				.optional()
				.describe(
					"Reasoning effort for this launch. Supported values depend on the agent; omit to use its default.",
				),
			resumeSessionId: z
				.string()
				.min(1)
				.optional()
				.describe(
					"The agent CLI's own session id to restore instead of starting fresh (e.g. `claude --resume <id>`). NOT the `sessionId` this tool returns, which is a Paradev terminal or chat session id. Use the id the agent reported (e.g. from the agent's own session list). Fails for agents without an id-based resume.",
				),
			attachmentIds: z
				.array(z.string().uuid())
				.optional()
				.describe(
					"Host-scoped attachment UUIDs. The host resolves these to absolute paths and appends them to the prompt.",
				),
		},
		handler: async (input, ctx) => {
			const result = await workspaceServiceCall<{
				sessionId: string;
				label: string;
				chatSessionId?: string;
			}>(input, ctx, "agents.run", "mutation", {
				workspaceId: input.workspaceId,
				agent: input.agent,
				prompt: input.prompt,
				model: input.model,
				effort: input.effort,
				resumeSessionId: input.resumeSessionId,
				attachmentIds: input.attachmentIds,
				surface: await resolveAgentSurface(ctx),
			});
			return fromAgentsRun(result);
		},
	});
}
