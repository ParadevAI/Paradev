import { FEATURE_FLAGS } from "@superset/shared/constants";
import { eq } from "@tanstack/db";
import { useLiveQuery } from "@tanstack/react-db";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useFeatureFlagEnabled } from "posthog-js/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { HostShapedWorkspace } from "renderer/hooks/host-workspaces/useHostWorkspaces";
import {
	type CloudWorkspaceRow,
	useCloudWorkspaces,
} from "renderer/hooks/useCloudWorkspaces";
import { useDelayElapsed } from "renderer/hooks/useDelayElapsed";
import { useUserPreferences } from "renderer/hooks/useUserPreferences";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { StateScreenShell } from "renderer/routes/_authenticated/_dashboard/components/StateScreenShell";
import { WorkspaceNotFoundState } from "renderer/routes/_authenticated/_dashboard/components/WorkspaceNotFoundState";
import { useUnarchiveCloudWorkspace } from "renderer/routes/_authenticated/_dashboard/hooks/useUnarchiveCloudWorkspace";
import { useCloudSidebarStore } from "renderer/routes/_authenticated/_dashboard/stores/cloudSidebarStore";
import { cloudWorkspaceTitle } from "renderer/routes/_authenticated/_dashboard/utils/cloudWorkspaceTitle";
import { useDashboardSidebarState } from "renderer/routes/_authenticated/hooks/useDashboardSidebarState";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import { useHostWorkspaces } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { useSandboxAccess } from "renderer/routes/_authenticated/providers/SandboxAccessProvider";
import { useWorkspaceTransactionsStore } from "renderer/stores/workspace-creates";
import { CloudWorkspaceArchivedState } from "../components/CloudWorkspaceArchivedState";
import { CloudWorkspaceProvisioningState } from "../components/CloudWorkspaceProvisioningState";
import { WorkspaceCreateErrorState } from "../components/WorkspaceCreateErrorState";
import { WorkspaceCreatingState } from "../components/WorkspaceCreatingState";
import { WorkspaceHostIncompatibleState } from "../components/WorkspaceHostIncompatibleState";
import { WorkspaceLoadStalledState } from "../components/WorkspaceLoadStalledState";
import { useArchivedCloudWorkspace } from "../hooks/useArchivedCloudWorkspace";
import { useRemoteHostStatus } from "../hooks/useRemoteHostStatus";
import {
	runVerdictWindow,
	useWorkspaceMissVerdict,
} from "../hooks/useWorkspaceMissVerdict";
import { WorkspaceProvider } from "../providers/WorkspaceProvider";

const LOAD_STALLED_AFTER_MS = 15_000;
const RETRY_CAP_MS = 10_000;

export const Route = createFileRoute(
	"/_authenticated/_dashboard/workspace/$workspaceId",
)({
	remountDeps: ({ params }) => ({ workspaceId: params.workspaceId }),
	component: WorkspaceLayout,
});

function WorkspaceLayout() {
	// Owned by this segment, so the param is available by definition. This used
	// to live on the parent route, which had to match its own child to recover
	// the id and then render an empty shell for the "no id" case that route
	// could always reach and this one cannot.
	const { workspaceId } = Route.useParams();
	const collections = useCollections();
	const { ensureWorkspaceInSidebar } = useDashboardSidebarState();
	const pendingTransaction = useWorkspaceTransactionsStore((state) =>
		workspaceId ? (state.byWorkspaceId[workspaceId] ?? null) : null,
	);
	// The create transaction clears when the workspaces.create mutation
	// settles — not when the host-served row first arrives, which happens
	// mid-create before agent/terminal panes are seeded.
	const isCreatePending = pendingTransaction?.type === "insert";

	const { toggleShowPresetsBar } = useUserPreferences();
	electronTrpc.menu.subscribe.useSubscription(undefined, {
		onData: (event) => {
			if (event.type === "toggle-presets-bar") {
				toggleShowPresetsBar();
			}
		},
	});

	const {
		workspaces: hostWorkspaces,
		isReady,
		hostsSettled,
		cache,
	} = useHostWorkspaces();
	const hostWorkspace = useMemo(
		() =>
			workspaceId != null
				? (hostWorkspaces.find((candidate) => candidate.id === workspaceId) ??
					null)
				: null,
		[hostWorkspaces, workspaceId],
	);
	// A sandbox target has no v2_hosts row for the remote version gate to check.
	// An awake one also joins the fan-out as its own host.
	const { targets: sandboxes } = useSandboxAccess();
	const sandbox =
		sandboxes.find((candidate) => candidate.workspaceId === workspaceId) ??
		null;
	const isCloud = sandbox !== null;
	// The cloud row exists from the moment the workspace is created, which is
	// well before there is a sandbox to serve it.
	const cloudFlag = useFeatureFlagEnabled(FEATURE_FLAGS.CLOUD_WORKSPACES);
	const { workspaces: cloudWorkspaces = [], organizationId } =
		useCloudWorkspaces();
	const cloudEnabled = Boolean(cloudFlag && organizationId);
	const cloudWorkspace =
		cloudWorkspaces.find((row) => row.id === workspaceId) ?? null;
	// A cloud workspace with a target opens on its own row; the box's row, when
	// the fan-out has it, is the same workspace with live fields. The box seeds
	// its row with a placeholder name: the cloud row owns the real one.
	const workspace = useMemo(() => {
		if (hostWorkspace) {
			return cloudWorkspace
				? { ...hostWorkspace, name: cloudWorkspaceTitle(cloudWorkspace) }
				: hostWorkspace;
		}
		return isCloud && cloudWorkspace
			? hostShapedCloudWorkspace(cloudWorkspace)
			: null;
	}, [hostWorkspace, isCloud, cloudWorkspace]);
	const archivedCloudWorkspace = useArchivedCloudWorkspace(
		workspaceId,
		!workspace && !cloudWorkspace,
	);
	const unarchive = useUnarchiveCloudWorkspace();
	const { data: failedEntries } = useLiveQuery(
		(q) =>
			q
				.from({ failed: collections.failedWorkspaceCreates })
				.where(({ failed }) => eq(failed.id, workspaceId ?? "")),
		[collections, workspaceId],
	);
	const failedEntry = failedEntries?.[0] ?? null;

	const setCloudInSidebar = useCloudSidebarStore((state) => state.setInSidebar);
	const lastEnsuredWorkspaceIdRef = useRef<string | null>(null);
	useEffect(() => {
		if (!workspace || lastEnsuredWorkspaceIdRef.current === workspace.id)
			return;
		lastEnsuredWorkspaceIdRef.current = workspace.id;
		ensureWorkspaceInSidebar(workspace.id, workspace.projectId);
	}, [ensureWorkspaceInSidebar, workspace]);

	const lastShownCloudWorkspaceIdRef = useRef<string | null>(null);
	useEffect(() => {
		if (
			!workspace ||
			!cloudWorkspace ||
			lastShownCloudWorkspaceIdRef.current === cloudWorkspace.id
		)
			return;
		lastShownCloudWorkspaceIdRef.current = cloudWorkspace.id;
		setCloudInSidebar(cloudWorkspace.organizationId, cloudWorkspace.id, true);
	}, [setCloudInSidebar, workspace, cloudWorkspace]);

	// Sandboxes ship with the app's own host-service build, so the remote
	// version gate has nothing to check and no host row to check it against.
	const hostStatus = useRemoteHostStatus(isCloud ? null : workspace);

	// "Not found" is a verdict, not a cache read: a CLI-created workspace can
	// trail its own deep link (missed broadcast, second host-service instance,
	// stale boot snapshot), so the route forces a refetch and waits for it —
	// bounded — before declaring the id missing.
	const utils = cloudTrpc.useUtils();
	const { refetchAll: refetchHosts } = cache;
	const refetchAll = useCallback(async () => {
		await Promise.all([
			refetchHosts(),
			cloudEnabled &&
				organizationId &&
				utils.cloudWorkspace.list.refetch({ organizationId }, undefined, {
					cancelRefetch: false,
				}),
		]);
	}, [refetchHosts, cloudEnabled, organizationId, utils]);
	const missConfirmed = useWorkspaceMissVerdict(
		{
			workspaceId,
			workspaceFound: workspace !== null,
			suspended: pendingTransaction !== null || failedEntry !== null,
			hostsEnumerated: hostsSettled,
			hasLiveTargets: cache.hasLiveTargets || cloudEnabled,
			mirrorSettled: isReady,
		},
		refetchAll,
	);

	const isResolving =
		!workspace &&
		!cloudWorkspace &&
		!archivedCloudWorkspace?.deletedAt &&
		!failedEntry &&
		!pendingTransaction &&
		!missConfirmed;
	const loadStalled = useDelayElapsed(isResolving, LOAD_STALLED_AFTER_MS);
	const [isRetryingLoad, setIsRetryingLoad] = useState(false);
	const retryLoad = useCallback(async () => {
		setIsRetryingLoad(true);
		try {
			await runVerdictWindow(async () => {
				// Without data, invalidate joins a hung roster fetch instead of replacing it.
				await utils.host.roster.cancel();
				await Promise.all([utils.host.roster.invalidate(), refetchAll()]);
			}, RETRY_CAP_MS);
		} finally {
			setIsRetryingLoad(false);
		}
	}, [utils, refetchAll]);

	if (!workspace && cloudWorkspace) {
		return (
			<StateScreenShell>
				<CloudWorkspaceProvisioningState
					workspaceId={cloudWorkspace.id}
					name={cloudWorkspaceTitle(cloudWorkspace)}
					status={cloudWorkspace.status}
				/>
			</StateScreenShell>
		);
	}

	if (!workspace && archivedCloudWorkspace?.deletedAt) {
		return (
			<StateScreenShell>
				<CloudWorkspaceArchivedState
					name={archivedCloudWorkspace.name}
					archivedAt={archivedCloudWorkspace.deletedAt}
					onUnarchive={() => unarchive(archivedCloudWorkspace.id)}
				/>
			</StateScreenShell>
		);
	}

	if (!workspace) {
		if (failedEntry) {
			return (
				<StateScreenShell>
					<WorkspaceCreateErrorState entry={failedEntry} />
				</StateScreenShell>
			);
		}
		if (!missConfirmed) {
			return (
				<StateScreenShell>
					{loadStalled ? (
						<WorkspaceLoadStalledState
							workspaceId={workspaceId}
							isRetrying={isRetryingLoad}
							onRetry={() => void retryLoad()}
						/>
					) : null}
				</StateScreenShell>
			);
		}
		return (
			<StateScreenShell>
				<WorkspaceNotFoundState
					workspaceId={workspaceId}
					browseTo="/workspaces"
				/>
			</StateScreenShell>
		);
	}

	if (isCreatePending) {
		return (
			<StateScreenShell>
				<WorkspaceCreatingState
					name={workspace.name}
					branch={workspace.branch}
					startedAt={pendingTransaction.createdAt.getTime()}
					workspaceReady={
						hostWorkspace ? Boolean(hostWorkspace.worktreePath) : true
					}
					isSession={workspace.type === "session"}
				/>
			</StateScreenShell>
		);
	}

	if (!isCloud) {
		if (hostStatus.status === "incompatible") {
			return (
				<StateScreenShell>
					<WorkspaceHostIncompatibleState
						hostId={hostStatus.hostId}
						hostUrl={hostStatus.hostUrl}
						hostName={hostStatus.hostName}
						hostVersion={hostStatus.hostVersion}
						minVersion={hostStatus.minVersion}
						installSource={hostStatus.installSource}
					/>
				</StateScreenShell>
			);
		}
		if (hostStatus.status === "loading") {
			return <StateScreenShell>{null}</StateScreenShell>;
		}
	}

	return (
		<WorkspaceProvider workspace={workspace}>
			<Outlet />
		</WorkspaceProvider>
	);
}

function hostShapedCloudWorkspace(row: CloudWorkspaceRow): HostShapedWorkspace {
	return {
		id: row.id,
		organizationId: row.organizationId,
		hostId: row.id,
		name: cloudWorkspaceTitle(row),
		branch: row.branch,
		projectId: null,
		type: "local",
		createdByUserId: row.createdByUserId,
		taskId: null,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
	};
}
