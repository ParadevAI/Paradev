import type { AppRouter as HostServiceRouter } from "@superset/host-service/router";
import type { AppRouter } from "@superset/trpc";
import type { TRPCClient } from "@trpc/client";

export type ApiClient = TRPCClient<AppRouter>;
export type HostClient = TRPCClient<HostServiceRouter>;

/**
 * What an operation can reach. The CLI and the MCP each build one over their
 * own transport; an operation never knows which.
 */
export interface ToolContext {
	organizationId: string;
	api: ApiClient;
	/** The host-service a workspace runs on: `hostId`'s, or the cloud workspace's own when absent. */
	workspaceHost(workspaceId: string, hostId?: string): Promise<HostClient>;
	/** A host's host-service by machine id. */
	host(hostId: string): Promise<HostClient>;
	/** Ends a wait early: the CLI's Ctrl+C, or a closed MCP request. */
	signal?: AbortSignal;
	/** The realtime service and a user JWT it accepts; page storage lives there. */
	realtime?(): Promise<{ url: string; jwt: string }>;
	/** Online state per host id, read without the API; null when it could not be read. */
	hostPresence?(hostIds: string[]): Promise<Record<string, boolean> | null>;
}
