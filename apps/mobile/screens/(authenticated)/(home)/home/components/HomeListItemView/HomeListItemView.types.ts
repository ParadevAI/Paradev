import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import type {
	HostWorkspaceItem,
	HostWorkspacesCacheOps,
} from "@/hooks/useHostWorkspaces";
import type { OrgPullRequest } from "@/screens/(authenticated)/hooks/usePullRequests";
import type { CloudPullRequest } from "../../hooks/useCloudPullRequests";
import type {
	TerminalAttention,
	TerminalRowData,
} from "../../hooks/useHostTerminals";
import type { TagFolderActions } from "../../hooks/useTagFolderActions";

export interface HomeListContext {
	cache: HostWorkspacesCacheOps;
	cloudCache: HostWorkspacesCacheOps;
	viewerId: string | null;
	projectAvatar: (
		workspace: HostWorkspaceItem,
	) => { name: string; iconUrl: string | null } | null;
	cloudRepoFullName: (workspaceId: string) => string | null;
	attentionByWorkspace: ReadonlyMap<string, TerminalAttention>;
	terminalsByWorkspace: ReadonlyMap<string, TerminalRowData[]>;
	hostPullRequest: (workspace: HostWorkspaceItem) => OrgPullRequest | undefined;
	cloudPullRequest: (workspaceId: string) => CloudPullRequest | undefined;
	folderActionsFor: (machineId: string) => TagFolderActions | null;
	/** Untags every Cloud row that carries the group's tag. */
	onDeleteCloudFolder: (
		tag: string,
		rows: readonly CloudWorkspaceRow[],
	) => Promise<void>;
	onCopied: () => void;
	onRetryPresence: () => Promise<void>;
	onTogglePlace: (placeId: string) => void;
	onToggleSection: (placeId: string, key: string) => void;
	/** Opens the composer aimed at a project, or a machine's sessions when null. */
	onNewWorkspace: (projectId: string | null, machineId: string) => void;
}
