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

/** A Cloud repository's groups, for the group menus of its headers. */
export interface CloudProjectGroups {
	/** The host whose project keeps the groups' names and colors; null when no host has the repository. */
	settings: { machineId: string; projectId: string } | null;
	/** Every row of the repository, for Delete group. */
	rows: CloudWorkspaceRow[];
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
			kind: "placeEmpty";
			placeId: string;
			/** Null while the place has not answered yet. */
			label: string | null;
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
	  }
	| ({
			kind: "folderHeader";
			machineId: string;
			collapsed: boolean;
			attention: TerminalAttention | null;
			offline: boolean;
			bar?: GroupBarSpan | null;
	  } & (
			| { folder: TagFolderGroup<HostWorkspaceItem>; groups: ProjectGroups }
			| {
					folder: TagFolderGroup<CloudWorkspaceRow>;
					groups: null;
					cloudGroups: CloudProjectGroups;
			  }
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
			/** Set for a row inside a group: its colour and piece of the group's bar. */
			group?: { color: string | null; bar: GroupBarSpan | null };
	  };
