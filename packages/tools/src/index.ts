export type { ApiClient, HostClient, ToolContext } from "./context";
export { ToolError } from "./errors";
export {
	clearAgentStatusAfterInterrupt,
	observeAgent,
	resolveAgentTerminal,
	waitForAgent,
} from "./lib/agent-binding";
export { type AgentSurface, resolveAgentSurface } from "./lib/agent-surface";
export {
	AGENT_WAIT_TARGETS,
	type AgentObservation,
	type AgentWaitState,
	type AgentWaitTarget,
	agentWaitState,
	pollUntil,
} from "./lib/agent-wait";
export { readChatTerminal } from "./lib/chat-terminal";
export { buildHandoffPromptFromTerminal } from "./lib/terminal-handoff";
export { INTERRUPT_KEYS, parseTerminalKeys } from "./lib/terminal-keys";
export {
	createApiClient,
	createHostClient,
	createProcedureClient,
	type ProcedureCall,
} from "./links";
export {
	type AnyOperation,
	defineOperation,
	type Operation,
	type ToolHints,
} from "./operation";
export { OPERATIONS } from "./operations";
export { agentsCreate } from "./operations/agents/create";
