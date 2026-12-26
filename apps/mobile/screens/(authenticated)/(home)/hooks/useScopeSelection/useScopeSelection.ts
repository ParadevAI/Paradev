import { useMemo } from "react";
import { type OrgHost, useOrgHosts } from "@/hooks/useOrgHosts";
import { useWorkspacesFilterStore } from "@/screens/(authenticated)/(home)/home/stores/workspacesFilterStore";
import {
	isAllHostsOffered,
	isEverything,
	resolveSelection,
	type ScopeSelection,
	type SelectionLabel,
	selectedHosts,
	selectionLabel,
	selectionScope,
	type WorkspaceScope,
} from "@/screens/(authenticated)/(home)/utils/scopeSelection";

export interface ScopeSelectionValue {
	selection: ScopeSelection;
	scope: WorkspaceScope;
	/** The ticked machines, by name. Callers query only the online ones. */
	hosts: OrgHost[];
	cloud: boolean;
	/** The one machine when it is the only place ticked. */
	selectedHost: OrgHost | null;
	orgHosts: OrgHost[];
	allOffered: boolean;
	everything: boolean;
	label: SelectionLabel;
}

export function useScopeSelection(): ScopeSelectionValue {
	const saved = useWorkspacesFilterStore((store) => store.selection);
	const { hosts, query } = useOrgHosts();
	const hostsAnswered = query.isSuccess;

	return useMemo(() => {
		const orgHosts = [...hosts].sort((a, b) => a.name.localeCompare(b.name));
		const selection = resolveSelection({
			saved,
			hosts: orgHosts,
			hostsAnswered,
		});
		const ticked = selectedHosts(orgHosts, selection);
		const scope = selectionScope(selection);
		return {
			selection,
			scope,
			hosts: ticked,
			cloud: selection.cloud,
			selectedHost: scope === "host" ? (ticked[0] ?? null) : null,
			orgHosts,
			allOffered: isAllHostsOffered(orgHosts.length),
			everything: isEverything(selection, orgHosts),
			label: selectionLabel(selection, orgHosts),
		};
	}, [saved, hosts, hostsAnswered]);
}
