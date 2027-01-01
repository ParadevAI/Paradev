import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { type AnyOperation, OPERATIONS } from "@superset/tools";
import {
	type McpToolCallEmitter,
	setServerToolCallEmitter,
} from "../define-tool";
import { registerOperation } from "../register-operation";
import { WORKSPACE_BOARD_URI } from "../resources/workspace-board";
import { mcpWorkspacesList } from "./workspaces/list";

const OPERATION_OVERRIDES: Record<string, AnyOperation> = {
	workspaces_list: mcpWorkspacesList,
};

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
		registerOperation(
			server,
			OPERATION_OVERRIDES[operation.name] ?? operation,
			OPERATION_META[operation.name],
		);
	}
}
