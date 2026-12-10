import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { OPERATIONS } from "@superset/tools";
import {
	type McpToolCallEmitter,
	setServerToolCallEmitter,
} from "../define-tool";
import { registerOperation } from "../register-operation";
import { WORKSPACE_BOARD_URI } from "../resources/workspace-board";

const OPERATION_META: Record<string, Record<string, unknown>> = {
	workspaces_list: { ui: { resourceUri: WORKSPACE_BOARD_URI } },
};

export interface RegisterToolsOptions {
	onToolCall?: McpToolCallEmitter;
}

export function registerTools(
	server: McpServer,
	options?: RegisterToolsOptions,
): void {
	setServerToolCallEmitter(server, options?.onToolCall);
	for (const operation of OPERATIONS) {
		registerOperation(server, operation, OPERATION_META[operation.name]);
	}
}
