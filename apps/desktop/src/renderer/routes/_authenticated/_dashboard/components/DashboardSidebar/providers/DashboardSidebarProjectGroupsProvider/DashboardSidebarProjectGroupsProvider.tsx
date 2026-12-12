import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useMemo,
	useState,
} from "react";
import type { SidebarProjectGroup } from "renderer/routes/_authenticated/providers/CollectionsProvider/dashboardSidebarLocal/schema";
import { useSidebarProjectGroups } from "../../hooks/useSidebarProjectGroups";
import { ProjectGroupDialog } from "./components/ProjectGroupDialog";

interface DashboardSidebarProjectGroupsValue {
	groups: SidebarProjectGroup[];
	/** False at the section limit. */
	canCreateGroup: boolean;
	/** Opens the name dialog; the new section takes `projectId` when given. */
	requestCreateGroup: (projectId?: string) => void;
	requestRenameGroup: (groupId: string) => void;
	removeGroup: (groupId: string) => void;
	toggleGroupCollapsed: (groupId: string) => void;
	setProjectGroup: (projectId: string, groupId: string | null) => void;
}

type DialogRequest =
	| { type: "create"; key: string; projectId: string | null }
	| { type: "rename"; key: string; groupId: string; name: string };

const DashboardSidebarProjectGroupsContext =
	createContext<DashboardSidebarProjectGroupsValue | null>(null);

export function DashboardSidebarProjectGroupsProvider({
	children,
}: {
	children: ReactNode;
}) {
	const {
		groups,
		canCreateGroup,
		createGroup,
		renameGroup,
		removeGroup,
		toggleGroupCollapsed,
		setProjectGroup,
	} = useSidebarProjectGroups();
	const [request, setRequest] = useState<DialogRequest | null>(null);

	// Opened a tick late: the menu that asks for the dialog moves focus as it
	// closes, which would dismiss a dialog opened in the same tick.
	const openDialog = useCallback((next: DialogRequest) => {
		setTimeout(() => setRequest(next), 0);
	}, []);
	const requestCreateGroup = useCallback(
		(projectId?: string) => {
			openDialog({
				type: "create",
				key: crypto.randomUUID(),
				projectId: projectId ?? null,
			});
		},
		[openDialog],
	);
	const requestRenameGroup = useCallback(
		(groupId: string) => {
			const group = groups.find((item) => item.id === groupId);
			if (!group) return;
			openDialog({
				type: "rename",
				key: crypto.randomUUID(),
				groupId,
				name: group.name,
			});
		},
		[groups, openDialog],
	);

	const handleSubmit = (name: string) => {
		if (request?.type === "rename") {
			renameGroup(request.groupId, name);
		} else if (request?.type === "create") {
			const groupId = createGroup(name);
			if (groupId && request.projectId) {
				setProjectGroup(request.projectId, groupId);
			}
		}
		setRequest(null);
	};

	const value = useMemo(
		() => ({
			groups,
			canCreateGroup,
			requestCreateGroup,
			requestRenameGroup,
			removeGroup,
			toggleGroupCollapsed,
			setProjectGroup,
		}),
		[
			groups,
			canCreateGroup,
			requestCreateGroup,
			requestRenameGroup,
			removeGroup,
			toggleGroupCollapsed,
			setProjectGroup,
		],
	);

	return (
		<DashboardSidebarProjectGroupsContext.Provider value={value}>
			{children}
			<ProjectGroupDialog
				request={
					request && {
						key: request.key,
						initialName: request.type === "rename" ? request.name : null,
					}
				}
				onOpenChange={(open) => {
					if (!open) setRequest(null);
				}}
				onSubmit={handleSubmit}
			/>
		</DashboardSidebarProjectGroupsContext.Provider>
	);
}

export function useDashboardSidebarProjectGroups(): DashboardSidebarProjectGroupsValue {
	const value = useContext(DashboardSidebarProjectGroupsContext);
	if (!value) {
		throw new Error(
			"useDashboardSidebarProjectGroups must be used within DashboardSidebarProjectGroupsProvider",
		);
	}
	return value;
}
