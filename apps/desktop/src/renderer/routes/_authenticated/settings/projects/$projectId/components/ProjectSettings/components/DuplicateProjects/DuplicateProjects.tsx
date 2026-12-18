import { Trans } from "@lingui/react/macro";
import { formatNumber } from "@superset/i18n/format";
import { repositoryIdentity } from "@superset/shared/repository-identity";
import { Button } from "@superset/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import { useQueries } from "@tanstack/react-query";
import { useState } from "react";
import {
	type HostProjectItem,
	useHostProjects,
} from "renderer/hooks/host-projects/useHostProjects";
import { useKnownHosts } from "renderer/hooks/known-hosts/useKnownHosts";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useHostWorkspaces } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { useProjectMergeStore } from "renderer/stores/project-merge";

export function DuplicateProjects({ project }: { project: HostProjectItem }) {
	const { projects, hostResults, isReady } = useHostProjects();
	const { hosts } = useKnownHosts();
	const {
		workspaces,
		archivedWorkspaces,
		isReady: workspacesReady,
	} = useHostWorkspaces();
	const organizationId = useActiveOrganizationId();
	const pending = useProjectMergeStore((state) => state.pending);
	const setPending = useProjectMergeStore((state) => state.setPending);
	const setOpen = useProjectMergeStore((state) => state.setOpen);
	const [selected, setSelected] = useState<HostProjectItem | null>(null);
	const identityQueries = useQueries({
		queries: hostResults.map((result) => ({
			queryKey: [
				"project-repository-identities",
				result.target.organizationId,
				result.target.machineId,
			],
			enabled: Boolean(result.target.hostUrl && result.reachable),
			queryFn: () =>
				getHostServiceClientByUrl(
					result.target.hostUrl as string,
				).project.repositoryIdentities.query(),
			staleTime: 5_000,
		})),
	});
	const identityFor = (item: HostProjectItem) => {
		const identities = hostResults.flatMap((host, index) => {
			if (!item.hostIds.includes(host.target.machineId)) return [];
			const row = identityQueries[index]?.data?.find(
				(entry) => entry.id === item.id,
			);
			return row?.identity ? [row.identity] : [];
		});
		const unique = [...new Set(identities)];
		return unique.length === 1
			? unique[0]
			: unique.length
				? null
				: item.repoUrl
					? repositoryIdentity(item.repoUrl)
					: null;
	};
	const identity = identityFor(project);
	const matches = identity
		? projects.filter(
				(other) => other.id !== project.id && identityFor(other) === identity,
			)
		: [];
	const unavailable =
		!isReady ||
		!workspacesReady ||
		hostResults.some(
			(result, index) =>
				!result.target.hostUrl ||
				!result.reachable ||
				!identityQueries[index]?.isSuccess,
		);
	const overlapping = selected?.hostIds.some((hostId) =>
		project.hostIds.includes(hostId),
	);
	const hostNames = (ids: string[]) =>
		ids
			.map((id) => hosts.find((host) => host.machineId === id)?.name ?? id)
			.join(", ");
	const workspaceCount = (id: string) =>
		[...workspaces, ...archivedWorkspaces].filter(
			(workspace) => workspace.projectId === id,
		).length;
	if (pending)
		return (
			<div className="mb-6">
				{pending.organizationId === organizationId ? (
					<Button variant="outline" onClick={() => setOpen(true)}>
						<Trans>Resume project merge</Trans>
					</Button>
				) : (
					<p className="text-sm text-muted-foreground">
						<Trans>
							Finish the pending merge in the other organization first.
						</Trans>
					</p>
				)}
			</div>
		);
	if (!matches.length) return null;
	return (
		<div className="mb-6 rounded-md border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
			<p className="font-medium">
				<Trans>Possible duplicate projects</Trans>
			</p>
			<p className="mt-1 text-muted-foreground">
				<Trans>
					These projects use the same repository. Review them before merging.
				</Trans>
			</p>
			<div className="mt-3 flex flex-wrap gap-2">
				{matches.map((match) => (
					<Button
						key={match.id}
						variant="outline"
						size="sm"
						onClick={() => setSelected(match)}
					>
						{match.name}
						<span className="ml-2 text-muted-foreground">
							{hostNames(match.hostIds)}
						</span>
					</Button>
				))}
			</div>
			<Dialog
				open={selected !== null}
				onOpenChange={(open) => {
					if (!open) setSelected(null);
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>
							<Trans>Merge projects</Trans>
						</DialogTitle>
						<DialogDescription>
							<Trans>
								Move workspaces and references into this project. Repository
								folders stay on their devices.
							</Trans>{" "}
							<Trans>
								Keep all devices connected until the merge finishes.
							</Trans>{" "}
							<Trans>
								Wait until it finishes before creating workspaces or running
								automations.
							</Trans>
						</DialogDescription>
					</DialogHeader>
					{selected && (
						<div className="space-y-3 text-sm">
							<p>
								<Trans>From</Trans>: <strong>{selected.name}</strong> ·{" "}
								{hostNames(selected.hostIds)} · <Trans>Workspaces</Trans>:{" "}
								{formatNumber(workspaceCount(selected.id))}
							</p>
							<p>
								<Trans>To</Trans>: <strong>{project.name}</strong> ·{" "}
								{hostNames(project.hostIds)} · <Trans>Workspaces</Trans>:{" "}
								{formatNumber(workspaceCount(project.id))}
							</p>
							{unavailable && (
								<p className="text-destructive">
									<Trans>Connect all devices before merging projects.</Trans>
								</p>
							)}
							{overlapping && (
								<p className="text-destructive">
									<Trans>
										Both projects have checkouts on the same device. They cannot
										be merged yet.
									</Trans>
								</p>
							)}
						</div>
					)}
					<DialogFooter>
						<Button variant="ghost" onClick={() => setSelected(null)}>
							<Trans>Cancel</Trans>
						</Button>
						<Button
							disabled={
								!selected ||
								!organizationId ||
								!identity ||
								unavailable ||
								Boolean(overlapping)
							}
							onClick={() => {
								if (!selected || !organizationId || !identity) return;
								setPending({
									organizationId,
									sourceId: selected.id,
									targetId: project.id,
									repoIdentity: identity,
									hostIds: selected.hostIds,
									targetHostIds: project.hostIds,
									oldIds: [selected.id],
									started: false,
								});
								setSelected(null);
							}}
						>
							<Trans>Merge projects</Trans>
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
