import { type AnyOperation, OPERATIONS } from "@superset/tools";
import { agentsList } from "@superset/tools/operations/agents/list";
import { agentsRead } from "@superset/tools/operations/agents/read";
import { pagesWatchList } from "@superset/tools/operations/pages/watch-list";
import { projectsList } from "@superset/tools/operations/projects/list";
import { terminalsRead } from "@superset/tools/operations/terminals/read";
import { mcpEnvironmentsList } from "./environments/list";
import { withOptionalHost } from "./optional-host";
import { pagedList } from "./paged-list";
import { pagedText } from "./paged-text";
import { mcpPagesCommentsList } from "./pages/comments-list";
import { mcpPagesList } from "./pages/list";
import { mcpSessionsRead } from "./sessions/read";
import { mcpTasksList } from "./tasks/list";
import { mcpWorkspacesList } from "./workspaces/list";
import { mcpWorkspacesPullRequests } from "./workspaces/pull-requests";

/** Read tools that return one thing. Any other read tool returns rows, and is paged. */
export const SINGLE_RESULT_TOOLS = new Set([
	"agents_explain",
	"agents_wait",
	"automations_get",
	"automations_get_prompt",
	"environments_config_get",
	"pages_get",
	"pages_pull",
	"plugins_request_connection",
	"tasks_get",
	"terminals_wait",
	"workspaces_get",
	"workspaces_move_status",
	"workspaces_open",
]);

const OPERATION_OVERRIDES: Record<string, AnyOperation> = {
	agents_list: pagedList(withOptionalHost(agentsList)),
	agents_read: pagedText(agentsRead),
	environments_list: pagedList(mcpEnvironmentsList),
	pages_comments_list: pagedList(mcpPagesCommentsList),
	pages_list: mcpPagesList,
	pages_watch_list: pagedList(withOptionalHost(pagesWatchList)),
	projects_list: pagedList(withOptionalHost(projectsList)),
	sessions_read: mcpSessionsRead,
	tasks_list: pagedList(mcpTasksList),
	terminals_read: pagedText(terminalsRead),
	workspaces_list: mcpWorkspacesList,
	workspaces_pull_requests: pagedList(mcpWorkspacesPullRequests),
};

export const MCP_OPERATIONS = OPERATIONS.map((operation): AnyOperation => {
	const override = OPERATION_OVERRIDES[operation.name];
	if (override) return override;
	const returnsRows =
		operation.annotations.readOnlyHint &&
		!SINGLE_RESULT_TOOLS.has(operation.name);
	return returnsRows ? pagedList(operation) : operation;
});
