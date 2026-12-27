import type { WorkspaceState } from "@superset/panes";
import type {
	AgentLifecyclePayload,
	TerminalLifecyclePayload,
} from "@superset/workspace-client";
import { playRingtone } from "renderer/lib/ringtones/play";
import { electronTrpcClient } from "renderer/lib/trpc-client";
import type { PaneViewerData } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/types";
import { useNotificationStore } from "renderer/stores/notifications";
import { applyRememberedPaneSelection } from "renderer/stores/pane-selection";
import { useRingtoneStore } from "renderer/stores/ringtone";
import { isChatTerminal, lifecycleChimes } from "./lifecycleChime";
import { getNativeNotificationContent } from "./notificationContent";
import {
	isNotificationTargetVisible,
	type NotificationTarget,
	resolveNotificationTarget,
} from "./resolveNotificationTarget";

type PaneLayout = WorkspaceState<PaneViewerData> | null | undefined;

interface LocalPaneLayouts {
	paneLayout: PaneLayout;
	rightPaneLayout: PaneLayout;
}

function getLocalPaneLayouts({
	workspaceId,
	paneLayout,
	rightPaneLayout,
}: {
	workspaceId: string;
	paneLayout: PaneLayout;
	rightPaneLayout?: PaneLayout;
}): LocalPaneLayouts {
	return {
		paneLayout: paneLayout
			? applyRememberedPaneSelection(workspaceId, paneLayout)
			: paneLayout,
		rightPaneLayout: rightPaneLayout
			? applyRememberedPaneSelection(
					`${workspaceId}:rightPaneLayout`,
					rightPaneLayout,
				)
			: rightPaneLayout,
	};
}

/**
 * Marks visible targets as seen (terminal statuses are derived from host
 * agent bindings, so an event landing while the user watches must not turn
 * into `review`) and shows the notification with its chime. macOS plays the
 * chime as the notification's sound, so Focus silences it. Other platforms
 * play it here, unless main reports Do Not Disturb. Both are suppressed when
 * the target pane is visible and the window is focused.
 */
export function handleAgentLifecycleEvent({
	workspaceId,
	workspaceName,
	projectName,
	payload,
	paneLayout,
	rightPaneLayout,
	volume,
	muted,
}: {
	workspaceId: string;
	workspaceName: string;
	projectName?: string;
	payload: AgentLifecyclePayload;
	paneLayout: PaneLayout;
	rightPaneLayout?: PaneLayout;
	volume: number;
	muted: boolean;
}): void {
	const layouts = getLocalPaneLayouts({
		workspaceId,
		paneLayout,
		rightPaneLayout,
	});
	const target = resolveNotificationTarget({
		workspaceId,
		payload,
		...layouts,
	});
	markSeenIfTargetVisible({ payload, layouts, target });

	// Only Stop and PermissionRequest deserve sound. Start fires per-prompt
	// (the working spinner is feedback enough); Attached/Detached fire on
	// agent boot and clean exit, neither of which is a "your agent finished"
	// moment.
	if (
		payload.eventType === "Start" ||
		payload.eventType === "Attached" ||
		payload.eventType === "Detached"
	) {
		return;
	}
	if (shouldSuppress(target, layouts)) return;

	const isChat = isChatTerminal(payload.terminalId, [
		layouts.paneLayout,
		layouts.rightPaneLayout,
	]);
	const chime = lifecycleChimes(payload, isChat);
	void showNativeNotification({
		payload,
		workspaceId,
		workspaceName,
		projectName,
		target,
		chime,
	}).then((appChimes) => {
		if (!appChimes) return;
		const ringtoneId = useRingtoneStore.getState().selectedRingtoneId;
		void playRingtone({ ringtoneId, volume, muted });
	});
}

/**
 * Seen-marking half of `handleAgentLifecycleEvent`, for event paths that
 * must not chime (e.g. the Electron fallback for adopted shells).
 */
export function markAgentLifecycleTargetSeen({
	workspaceId,
	payload,
	paneLayout,
	rightPaneLayout,
}: {
	workspaceId: string;
	payload: AgentLifecyclePayload;
	paneLayout: PaneLayout;
	rightPaneLayout?: PaneLayout;
}): void {
	const layouts = getLocalPaneLayouts({
		workspaceId,
		paneLayout,
		rightPaneLayout,
	});
	const target = resolveNotificationTarget({
		workspaceId,
		payload,
		...layouts,
	});
	markSeenIfTargetVisible({ payload, layouts, target });
}

export function handleTerminalLifecycleEvent({
	payload,
}: {
	payload: TerminalLifecyclePayload;
}): void {
	if (payload.eventType !== "exit") return;
	useNotificationStore.getState().pruneTerminalSeen(payload.terminalId);
}

function markSeenIfTargetVisible({
	payload,
	layouts,
	target,
}: {
	payload: AgentLifecyclePayload;
	layouts: LocalPaneLayouts;
	target: NotificationTarget;
}): void {
	const targetVisible = isNotificationTargetVisible({
		currentWorkspaceId: getCurrentWorkspaceId(),
		...layouts,
		target,
	});
	if (!targetVisible) return;
	useNotificationStore
		.getState()
		.markTerminalSeen(payload.terminalId, payload.occurredAt);
}

function getCurrentWorkspaceId(): string | null {
	try {
		// Matches both `/workspace/<id>` and `/workspace/<id>` route shapes.
		const match = window.location.hash.match(/\/(?:v2-)?workspace\/([^/?#]+)/);
		return match ? decodeURIComponent(match[1] ?? "") : null;
	} catch {
		return null;
	}
}

function shouldSuppress(
	target: NotificationTarget,
	layouts: LocalPaneLayouts,
): boolean {
	if (typeof document !== "undefined" && document.hidden) return false;
	if (typeof window !== "undefined" && !document.hasFocus()) return false;

	return isNotificationTargetVisible({
		currentWorkspaceId: getCurrentWorkspaceId(),
		...layouts,
		target,
	});
}

/** Resolves to whether the app must play the chime itself. */
async function showNativeNotification({
	payload,
	workspaceId,
	workspaceName,
	projectName,
	target,
	chime,
}: {
	payload: AgentLifecyclePayload;
	workspaceId: string;
	workspaceName: string;
	projectName?: string;
	target: NotificationTarget;
	chime: boolean;
}): Promise<boolean> {
	const { title, subtitle, body } = getNativeNotificationContent({
		workspaceName,
		projectName,
		payload,
	});

	try {
		const result = await electronTrpcClient.notifications.showNative.mutate({
			title,
			subtitle,
			body,
			chime,
			clickTarget: {
				workspaceId,
				source: { type: "terminal", id: target.terminalId },
			},
		});
		return result.appChimes;
	} catch (error) {
		console.warn("[notifications] failed to show native notification:", error);
		return chime;
	}
}
