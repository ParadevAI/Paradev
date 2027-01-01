import { isCloudUsageRefusal } from "@superset/shared/billing";
import { isLiveCloudWorkspaceStatus } from "@superset/shared/cloud-workspace-status";
import {
	openSandboxTarget,
	sandboxHostUrl,
} from "@superset/shared/sandbox/open";
import {
	createFailureStreak,
	shownWakeError,
	wakeRefetchInterval,
} from "@superset/shared/sandbox/wake";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import { useSandboxWakesStore } from "@/hooks/useCloudWorkspaces/stores/sandboxWakesStore";
import { type BillingRefusal, billingRefusal } from "@/lib/errors";
import { neverLoaded } from "@/lib/query";
import {
	addressSandboxAccess,
	holdSandboxHostUnlessKnown,
	isSandboxHost,
	sandboxTicketHeld,
	wakeSandboxAccess,
} from "@/lib/sandbox-access";
import { apiClient } from "@/lib/trpc/client";
import { fellAsleep } from "./utils/fellAsleep";
import { wakeRetry, wakeRetryDelayMs } from "./utils/wakeRetry";

/**
 * A wake is also what extends the sandbox's session: it stops after hours of
 * not being asked, and the next wake brings it back. Same cadence as the
 * desktop's open workspace.
 */
const KEEPALIVE_MS = 10 * 60 * 1000;
const RETRY_MS = 30_000;
const GATE_ORIGIN_STALE_MS = 10 * 60 * 1000;

const SANDBOX_ADDRESS_QUERY_KEY = ["cloud", "sandbox-address"] as const;
export const SANDBOX_WAKE_QUERY_KEY = ["cloud", "sandbox-wake"] as const;

export const gateOriginQuery = {
	queryKey: ["cloud", "cloudWorkspace", "gateOrigin"] as const,
	queryFn: () => apiClient.cloudWorkspace.gateOrigin.query(),
	staleTime: GATE_ORIGIN_STALE_MS,
	networkMode: "always" as const,
};

export interface SandboxTarget {
	/** The cloud workspace's id, which is also its host id. */
	workspaceId: string;
	organizationId: string;
	url: string;
}

export interface SandboxAccessValue {
	target: SandboxTarget | null;
	/** True from the first failed address until one succeeds. */
	isError: boolean;
	/** True until the sandbox has been woken since this workspace opened, also while its wake fails. */
	isWaking: boolean;
	refusal: BillingRefusal | null;
	/** The box has not been woken since this workspace opened and its wake failed for a reason other than usage. A failed keepalive of a woken box is not this. */
	wakeFailed: boolean;
	retry: () => void;
	retrying: boolean;
}

/**
 * Keeps the open cloud workspace addressed and awake, the way desktop's
 * SandboxAccessProvider does: the workspace is used at its gate URL straight
 * away, its requests held for a ticket, and waking runs beside the address
 * rather than after it. The wake hands back a fresh ticket, since a resumed
 * box can answer on a new domain.
 *
 * Only `owner` wakes, and every open wakes again: the wake is not cached past
 * its screen. Waking the rest of a list would resume and bill sandboxes
 * nobody is looking at.
 *
 * iOS freezes JS timers in the background, so the interval alone would come
 * back to a stopped sandbox after a long sleep; returning to the foreground
 * wakes it again.
 */
export function useSandboxAccess(
	cloud: CloudWorkspaceRow | null,
	{ owner = false }: { owner?: boolean } = {},
): SandboxAccessValue {
	const queryClient = useQueryClient();

	// `access` refuses a row that is not `awake` or `asleep`; a box still being
	// made is reached with the ticket its create answered.
	const ready =
		cloud && isLiveCloudWorkspaceStatus(cloud.status) ? cloud : null;
	const readyId = ready?.id ?? null;
	const addressKey = [...SANDBOX_ADDRESS_QUERY_KEY, readyId] as const;

	const address = useQuery({
		queryKey: addressKey,
		enabled: ready !== null,
		// The wake below re-mints every few minutes and writes its grant here.
		staleTime: Number.POSITIVE_INFINITY,
		networkMode: "always" as const,
		queryFn: async () => {
			const access = await addressSandboxAccess(readyId as string);
			return { url: access.url };
		},
		refetchInterval: (current) => (current.state.data ? false : RETRY_MS),
	});

	const { data: gate } = useQuery({
		...gateOriginQuery,
		enabled: cloud !== null,
	});
	const openUrl = gate && cloud ? sandboxHostUrl(gate.origin, cloud.id) : null;
	const [heldUrl, setHeldUrl] = useState<string | null>(null);
	useLayoutEffect(() => {
		if (!openUrl || !readyId) return;
		holdSandboxHostUnlessKnown(readyId, openUrl, () =>
			addressSandboxAccess(readyId),
		);
		setHeldUrl(openUrl);
		return () => setHeldUrl(null);
	}, [openUrl, readyId]);

	const [failureStreak] = useState(createFailureStreak);
	const wake = useQuery({
		queryKey: [...SANDBOX_WAKE_QUERY_KEY, readyId] as const,
		enabled: owner && ready !== null,
		networkMode: "always" as const,
		gcTime: 0,
		queryFn: async () => {
			const id = readyId as string;
			const access = await wakeSandboxAccess(id);
			const { byId, put } = useSandboxWakesStore.getState();
			if (byId[id] !== "restarting") put(id, "answered");
			queryClient.setQueryData(addressKey, { url: access.url });
			return { url: access.url };
		},
		retry: wakeRetry,
		retryDelay: wakeRetryDelayMs,
		// No refetchIntervalInBackground: that flag is about browser window
		// focus, which React Query never sees here — iOS freezes the timers
		// wholesale, and the AppState listener below is the resume path.
		refetchInterval: (current) =>
			wakeRefetchInterval(
				{
					error: current.state.error,
					consecutiveFailures: failureStreak(current.queryHash, current.state),
				},
				KEEPALIVE_MS,
			),
	});

	useEffect(() => {
		if (!owner) return;
		const subscription = AppState.addEventListener("change", (state) => {
			if (state !== "active") return;
			void queryClient.invalidateQueries({
				queryKey: SANDBOX_WAKE_QUERY_KEY,
			});
		});
		return () => subscription.remove();
	}, [owner, queryClient]);

	const status = ready?.status ?? null;
	const lastStatus = useRef(status);
	useEffect(() => {
		if (owner && fellAsleep(lastStatus.current, status))
			void queryClient.resetQueries({
				queryKey: [...SANDBOX_WAKE_QUERY_KEY, readyId],
			});
		lastStatus.current = status;
	}, [owner, status, readyId, queryClient]);

	const [kept, setKept] = useState<{ id: string | null; error: unknown }>({
		id: null,
		error: null,
	});
	const wakeError = shownWakeError(
		kept.id === readyId ? kept.error : null,
		wake.error,
		wake.isFetching,
	);
	if (kept.id !== readyId || kept.error !== wakeError) {
		setKept({ id: readyId, error: wakeError });
	}

	const addressedUrl = address.data?.url ?? null;
	const ticketHeld =
		openUrl !== null && (heldUrl === openUrl || sandboxTicketHeld(openUrl));
	// A held ticket does not mean this workspace has its address, and without one
	// its requests go to the relay.
	const hasAddress = cloud !== null && isSandboxHost(cloud.id);
	const refused = ready !== null && isCloudUsageRefusal(wakeError);
	const addressFailed = neverLoaded(address);
	return useMemo<SandboxAccessValue>(() => {
		const open =
			cloud && openUrl && hasAddress
				? openSandboxTarget({
						row: cloud,
						url: openUrl,
						organizationId: cloud.organizationId,
						ticketHeld,
					})
				: null;
		return {
			target:
				ready && addressedUrl && hasAddress
					? {
							workspaceId: ready.id,
							organizationId: ready.organizationId,
							url: addressedUrl,
						}
					: open && {
							workspaceId: open.workspaceId,
							organizationId: open.organizationId,
							url: open.url,
						},
			isError: addressFailed,
			isWaking: owner && ready !== null && wake.data === undefined && !refused,
			refusal: refused ? billingRefusal(wakeError) : null,
			wakeFailed:
				ready !== null &&
				wake.data === undefined &&
				wakeError != null &&
				!refused,
			retry: () => {
				if (ready === null) return;
				void address.refetch();
				if (owner) void wake.refetch({ cancelRefetch: false });
			},
			retrying: address.isFetching || wake.isFetching,
		};
	}, [
		cloud,
		ready,
		openUrl,
		ticketHeld,
		hasAddress,
		addressedUrl,
		addressFailed,
		owner,
		refused,
		wakeError,
		wake.data,
		wake.isFetching,
		wake.refetch,
		address.refetch,
		address.isFetching,
	]);
}
