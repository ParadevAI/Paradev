import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import type { HostWorkspaceItem } from "@/hooks/useHostWorkspaces";
import type { PlaceStatus } from "@/screens/(authenticated)/(home)/utils/placeStatus";
import type { TerminalAttention } from "./hooks/useHostTerminals/attention";
import type { TagFolderGroup } from "./utils/groupByTagFolder";

/** An item's piece of its group's colour bar, and whether its neighbours draw one too. */
export interface GroupBarSpan {
	color: string;
	joinTop: boolean;
	joinBottom: boolean;
}

/** A project's groups, for the group menus of its rows and headers. */
export interface ProjectGroups {
	machineId: string;
	projectId: string | null;
	folders: TagFolderGroup<HostWorkspaceItem>[];
	folderTags: string[];
	/** Every workspace in the scope, hidden ones included, for Delete group. */
	workspaces: HostWorkspaceItem[];
}

export type HomeListItem =
	| {
			kind: "placeLabel";
			/** A machine id, or "cloud". */
			placeId: string;
			name: string;
			status: PlaceStatus;
			lastSeenAt?: number | null;
			/** Offers Try again, for the single-host offline notice. */
			retry?: boolean;
			first?: boolean;
			collapsible?: boolean;
			collapsed?: boolean;
			count?: number;
			attention?: TerminalAttention | null;
	  }
	| {
			kind: "projectHeader";
			/** A machine id, or "cloud" for a Cloud repository's section. */
			machineId: string;
			projectId: string;
			name: string;
			iconUrl?: string | null;
			count: number;
			collapsed: boolean;
			attention: TerminalAttention | null;
			offline: boolean;
			/** A Cloud repository: no "+", the composer has one Cloud target. */
			cloud?: boolean;
			/** Lowercased GitHub owner/name, to merge a project's sections across places. */
			repo?: string | null;
			/** Where "+" creates, for a header that merges several places. */
			target?: { machineId: string; projectId: string | null } | null;
			afterLabel?: boolean;
			/** The section the project is in, or null. */
			groupId?: string | null;
	  }
	| {
			kind: "projectGroupHeader";
			/** Null on the label of the projects in no section. */
			groupId: string | null;
			name: string;
			collapsed: boolean;
			/** The workspaces in the section's projects. */
			count: number;
			attention: TerminalAttention | null;
			first?: boolean;
	  }
	| { kind: "projectGroupEmpty"; groupId: string }
	| ({
			kind: "folderHeader";
			machineId: string;
			collapsed: boolean;
			attention: TerminalAttention | null;
			offline: boolean;
			bar?: GroupBarSpan | null;
	  } & (
			| { folder: TagFolderGroup<HostWorkspaceItem>; groups: ProjectGroups }
			/** A Cloud group: read-only, its tag has no folder settings. */
			| { folder: TagFolderGroup<CloudWorkspaceRow>; groups: null }
	  ))
	| {
			kind: "workspace";
			workspace: HostWorkspaceItem;
			groups?: ProjectGroups;
			folderTag?: string | null;
			/** Set for a row inside a group: its colour and piece of the group's bar. */
			group?: { color: string | null; bar: GroupBarSpan | null };
			offline?: boolean;
			/** No project header above it, as in Pinned. */
			outsideProject?: boolean;
	  }
	| {
			kind: "hostOffline";
			hostName: string;
			lastSeenAt: number | null | undefined;
	  }
	| {
			kind: "sectionLabel";
			key: string;
			label: string;
			first?: boolean;
	  }
	| {
			kind: "cloudRow";
			row: CloudWorkspaceRow;
			/** No repo header above it, as in Pinned. */
			outsideProject?: boolean;
			grouped?: boolean;
	  };
