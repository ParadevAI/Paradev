import { type AnyOperation, OPERATIONS } from "@superset/tools";
import { mcpWorkspacesList } from "./workspaces/list";

const OPERATION_OVERRIDES: Record<string, AnyOperation> = {
	workspaces_list: mcpWorkspacesList,
};

/** The shared operations, as the MCP server offers them. */
export const MCP_OPERATIONS: AnyOperation[] = OPERATIONS.map(
	(operation) => OPERATION_OVERRIDES[operation.name] ?? operation,
);
