import { Trans, useLingui } from "@lingui/react/macro";
import { i18n } from "@superset/i18n";
import { errorMessage } from "@superset/i18n/errors";
import { Button } from "@superset/ui/button";
import { toast } from "@superset/ui/sonner";
import { useMutation } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { TRPCClientError } from "@trpc/client";
import { useMemo, useState } from "react";
import { GATED_FEATURES, usePaywall } from "renderer/components/Paywall";
import { apiTrpcClient } from "renderer/lib/api-trpc-client";
import { authClient } from "renderer/lib/auth-client";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { useCopyShareLink } from "renderer/routes/_authenticated/_dashboard/hooks/useCopyShareLink";
import { isTrueSearchParam } from "renderer/routes/_authenticated/_dashboard/utils/isTrueSearchParam";
import { useIsOrganizationOwner } from "renderer/routes/_authenticated/hooks/useIsOrganizationOwner";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import { HostOfflineRunDialog } from "../components/HostOfflineRunDialog";
import { useArchiveAutomations } from "../hooks/useArchiveAutomations";
import { useSetAutomationGroup } from "../hooks/useSetAutomationGroup";
import { listAutomationGroups } from "../utils/groupAutomations";
import { dispatchErrorCode, runErrorHelp } from "../utils/runErrorHelp";
import { AutomationBody } from "./components/AutomationBody";
import { AutomationBreadcrumbBar } from "./components/AutomationBreadcrumbBar";
import { AutomationDetailHeader } from "./components/AutomationDetailHeader";
import { AutomationDetailSkeleton } from "./components/AutomationDetailSkeleton";
import { PreviousRunsList } from "./components/PreviousRunsList";
import { VersionHistorySheet } from "./components/VersionHistorySheet";
import { WrongOrganizationNotice } from "./components/WrongOrganizationNotice";

type AutomationDetailSearch = {
	history?: boolean;
};

export const Route = createFileRoute(
	"/_authenticated/_dashboard/automations/$automationId/",
)({
	component: AutomationDetailPage,
	validateSearch: (
		search: Record<string, unknown>,
	): AutomationDetailSearch => ({
		history: isTrueSearchParam(search.history),
	}),
});

/** Reads the organization the server named on a wrong-active-org FORBIDDEN. */
function organizationFromError(params: unknown): { id: string | null } | null {
	if (typeof params !== "object" || params === null) return null;
	const { organizationName, organizationId } = params as Record<
		string,
		unknown
	>;
	// organizationName is what identifies this particular FORBIDDEN; the id is
	// only there to offer the switch.
	if (typeof organizationName !== "string" || !organizationName) return null;
	return { id: typeof organizationId === "string" ? organizationId : null };
}

const RUNS_PAGE_SIZE = 20;

function AutomationDetailPage() {
	const { t } = useLingui();
	const { automationId } = Route.useParams();
	const { history } = Route.useSearch();
	const navigate = useNavigate();
	const { data: session } = authClient.useSession();
	const isOrgOwner = useIsOrganizationOwner();
	const currentUserId = session?.user?.id;
	const [historyOpen, setHistoryOpen] = useState(history ?? false);
	const [hostOfflineOpen, setHostOfflineOpen] = useState(false);
	const { setGroup } = useSetAutomationGroup();
	const { data: allAutomations = [] } = cloudTrpc.automation.list.useQuery(
		undefined,
		{ staleTime: 30_000 },
	);
	const groups = useMemo(
		() => listAutomationGroups(allAutomations),
		[allAutomations],
	);
	const copyShareLink = useCopyShareLink();
	const { switchOrganization } = useCollections();

	// The prompt body rides its own procedure — `get` omits it.
	const automationQuery = cloudTrpc.automation.get.useQuery(
		{ id: automationId },
		{ refetchInterval: 60_000, staleTime: 30_000 },
	);
	const promptQuery = cloudTrpc.automation.getPrompt.useQuery(
		{ id: automationId },
		{ refetchInterval: 60_000, staleTime: 30_000 },
	);
	const automation = useMemo(() => {
		if (!automationQuery.data || !promptQuery.data) return undefined;
		return { ...automationQuery.data, prompt: promptQuery.data.prompt };
	}, [automationQuery.data, promptQuery.data]);

	// The same list All runs renders, filtered to this automation, so a run
	// reads identically on both screens and older history stays reachable.
	const runsQuery = cloudTrpc.automation.listOrgRuns.useInfiniteQuery(
		{ automationId, limit: RUNS_PAGE_SIZE, scope: "all", status: "all" },
		{
			getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
			staleTime: 30_000,
		},
	);
	const recentRuns = useMemo(
		() => runsQuery.data?.pages.flatMap((page) => page.runs) ?? [],
		[runsQuery.data],
	);

	const ownerUserId = automationQuery.data?.ownerUserId;
	const { data: memberRows = [] } = cloudTrpc.organization.listMembers.useQuery(
		undefined,
		{ staleTime: 30_000 },
	);
	const owner = memberRows.find(
		(member) => member.userId === ownerUserId,
	)?.user;
	const ownerName = owner?.name ?? owner?.email ?? null;

	const utils = cloudTrpc.useUtils();
	// Running and resuming are Pro (the server refuses them too); pausing,
	// editing, and archiving stay open to a downgraded org.
	const { gateFeature } = usePaywall();

	const setEnabledMutation = useMutation({
		mutationFn: (enabled: boolean) =>
			apiTrpcClient.automation.setEnabled.mutate({ id: automationId, enabled }),
		onSuccess: () => {
			void utils.automation.get.invalidate({ id: automationId });
			void utils.automation.list.invalidate();
		},
		onError: (error) =>
			toast.error(
				errorMessage(
					error,
					t({
						message: "Failed to update automation",
					}),
				),
			),
	});

	const runNowMutation = useMutation({
		mutationFn: () =>
			apiTrpcClient.automation.runNow.mutate({ id: automationId }),
		onSuccess: () =>
			toast.success(
				t({
					message: "Running now",
				}),
			),
		onError: (error) => {
			const code = dispatchErrorCode(error);
			if (code === "host_offline") {
				setHostOfflineOpen(true);
				return;
			}
			const help = runErrorHelp(code);
			if (help) {
				toast.error(i18n._(help));
				return;
			}
			toast.error(
				(error instanceof Error ? error.message : null) ??
					t({
						message: "Failed to trigger run",
					}),
			);
		},
	});

	const {
		archive,
		restore,
		confirmDelete,
		isPending: archivePending,
	} = useArchiveAutomations();

	if (!automation) {
		// A deleted automation is a NOT_FOUND from the server; anything else is a
		// failed read and must not be reported as a missing automation.
		const loadError =
			(!automationQuery.data && automationQuery.error) ||
			(!promptQuery.data && promptQuery.error) ||
			null;
		// A member looking at the wrong active organization, not a missing row —
		// the server resolves that case to FORBIDDEN and names the organization.
		const elsewhere =
			loadError instanceof TRPCClientError &&
			loadError.data?.code === "FORBIDDEN"
				? organizationFromError(loadError.data?.i18nParams)
				: null;
		const isMissing =
			loadError instanceof TRPCClientError &&
			loadError.data?.code === "NOT_FOUND";
		const switchTo = elsewhere?.id;
		// Keep the breadcrumb: a deep link is how people land here, so without it
		// there is no way back to the list.
		return (
			<div className="flex h-full w-full flex-col overflow-hidden">
				<AutomationBreadcrumbBar />
				{!loadError && (automationQuery.isPending || promptQuery.isPending) ? (
					<AutomationDetailSkeleton />
				) : elsewhere ? (
					<WrongOrganizationNotice
						description={errorMessage(loadError)}
						onSwitch={
							switchTo ? () => void switchOrganization(switchTo) : undefined
						}
					/>
				) : (
					<div className="flex flex-1 items-center justify-center text-sm text-muted-foreground select-text cursor-text">
						{loadError && !isMissing ? (
							<div className="flex flex-col items-center gap-3 px-6 text-center">
								<Trans>Couldn't load automation: {loadError.message}</Trans>
								<Button
									variant="outline"
									size="sm"
									onClick={() => {
										if (!automationQuery.data && automationQuery.isError)
											void automationQuery.refetch();
										if (!promptQuery.data && promptQuery.isError)
											void promptQuery.refetch();
									}}
								>
									<Trans>Try again</Trans>
								</Button>
							</div>
						) : (
							<Trans>Automation not found.</Trans>
						)}
					</div>
				)}
			</div>
		);
	}

	// Every automation mutation is owner-gated server-side; render teammates'
	// automations read-only instead of letting edits silently bounce. Unknown
	// session (still loading) stays editable — the server is the enforcement.
	const readOnly =
		currentUserId !== undefined && automation.ownerUserId !== currentUserId;
	const archived = automation.archivedAt !== null;

	return (
		<div className="flex h-full w-full flex-1 overflow-hidden">
			<div className="flex flex-1 flex-col overflow-hidden">
				<AutomationBody
					key={automation.id}
					renderHeader={(actions) => (
						<AutomationDetailHeader
							actions={actions}
							name={automation.name}
							group={automation.group}
							groups={groups}
							onMoveToGroup={(group) =>
								setGroup({ ids: [automation.id], name: automation.name, group })
							}
							onCopyLink={() => copyShareLink(`automations/${automation.id}`)}
							onArchive={() =>
								archive([automation], {
									onSuccess: ({ succeeded }) => {
										if (succeeded.length) void navigate({ to: "/automations" });
									},
								})
							}
							onRestore={() => restore([automation])}
							onDelete={() =>
								confirmDelete([automation], {
									onDeleted: () => navigate({ to: "/automations" }),
								})
							}
							onRunNow={() =>
								gateFeature(GATED_FEATURES.AUTOMATIONS, () =>
									runNowMutation.mutate(),
								)
							}
							onOpenHistory={() => setHistoryOpen(true)}
							archiveDisabled={archivePending}
							runNowDisabled={runNowMutation.isPending}
							readOnly={readOnly}
							archived={archived}
							canArchive={!readOnly || isOrgOwner}
						/>
					)}
					automation={automation}
					previousRuns={
						<PreviousRunsList
							runs={recentRuns}
							status={runsQuery.status}
							onRetry={() => void runsQuery.refetch()}
							hasMore={runsQuery.hasNextPage}
							isLoadingMore={runsQuery.isFetchingNextPage}
							loadMoreFailed={runsQuery.isFetchNextPageError}
							onLoadMore={() => void runsQuery.fetchNextPage()}
						/>
					}
					ownerName={ownerName}
					ownerImage={owner?.image}
					onToggleEnabled={(enabled) => {
						if (!enabled) {
							setEnabledMutation.mutate(false);
							return;
						}
						gateFeature(GATED_FEATURES.AUTOMATIONS, () =>
							setEnabledMutation.mutate(true),
						);
					}}
					toggleDisabled={setEnabledMutation.isPending}
					readOnly={readOnly}
					onRestore={
						!readOnly || isOrgOwner ? () => restore([automation]) : undefined
					}
					onDelete={
						!readOnly || isOrgOwner
							? () =>
									confirmDelete([automation], {
										onDeleted: () => navigate({ to: "/automations" }),
									})
							: undefined
					}
					restoreDisabled={archivePending}
					renderHistory={(hasUnsavedPrompt) => (
						<VersionHistorySheet
							hasUnsavedPrompt={hasUnsavedPrompt}
							automationId={automation.id}
							automationName={automation.name}
							currentPrompt={automation.prompt}
							// Versions are owner-gated server-side too; the header action is
							// hidden, but the ?history=true search param could still open it.
							open={!readOnly && !archived && historyOpen}
							onOpenChange={setHistoryOpen}
						/>
					)}
				/>
			</div>

			<HostOfflineRunDialog
				hostId={automation.targetHostId}
				open={hostOfflineOpen}
				onOpenChange={setHostOfflineOpen}
			/>
		</div>
	);
}
