import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { OPERATIONS } from "@superset/tools";
import {
	type McpToolCallEmitter,
	setServerToolCallEmitter,
} from "../define-tool";
import { registerOperation } from "../register-operation";

import * as workspacesCreate from "./workspaces/create";
import * as workspacesDelete from "./workspaces/delete";
import * as workspacesList from "./workspaces/list";
import * as workspacesUpdate from "./workspaces/update";

const REGISTRARS = [
	workspacesList,
	workspacesCreate,
	workspacesUpdate,
	workspacesDelete,
];

export interface RegisterToolsOptions {
	onToolCall?: McpToolCallEmitter;
}

export function registerTools(
	server: McpServer,
	options?: RegisterToolsOptions,
): void {
	setServerToolCallEmitter(server, options?.onToolCall);
	for (const mod of REGISTRARS) {
		mod.register(server);
	}
	for (const operation of OPERATIONS) {
		registerOperation(server, operation);
	}
}
