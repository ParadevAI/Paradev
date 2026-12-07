import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { OPERATIONS } from "@superset/tools";
import {
	type McpToolCallEmitter,
	setServerToolCallEmitter,
} from "../define-tool";
import { registerOperation } from "../register-operation";

import * as agentsList from "./agents/list";
import * as pagesCommentsList from "./pages/comments/list";
import * as pagesCommentsReply from "./pages/comments/reply";
import * as pagesCommentsResolve from "./pages/comments/resolve";
import * as pagesGet from "./pages/get";
import * as pagesList from "./pages/list";
import * as pagesPublish from "./pages/publish";
import * as pagesPull from "./pages/pull";
import * as pagesStorage from "./pages/storage";
import * as pagesVersions from "./pages/versions";
import * as terminalsClose from "./terminals/close";
import * as terminalsCreate from "./terminals/create";
import * as terminalsList from "./terminals/list";
import * as terminalsRead from "./terminals/read";
import * as terminalsSend from "./terminals/send";
import * as workspacesCreate from "./workspaces/create";
import * as workspacesDelete from "./workspaces/delete";
import * as workspacesList from "./workspaces/list";
import * as workspacesUpdate from "./workspaces/update";

const REGISTRARS = [
	workspacesList,
	workspacesCreate,
	workspacesUpdate,
	workspacesDelete,
	agentsList,
	terminalsCreate,
	terminalsList,
	terminalsSend,
	terminalsRead,
	terminalsClose,
	pagesList,
	pagesGet,
	pagesVersions,
	pagesPull,
	pagesStorage,
	pagesPublish,
	pagesCommentsList,
	pagesCommentsReply,
	pagesCommentsResolve,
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
