import type { WorkspaceStore } from "@superset/panes";
import { env } from "renderer/env.renderer";
import {
	type FolderLinkAction,
	type LinkAction,
	type ModifierEvent,
	PULL_REQUEST_LINKS,
	tierFor,
} from "renderer/lib/clickPolicy";
import {
	type PullRequestRef,
	pullRequestRefFromBareUrl,
	pullRequestRefFromUrl,
} from "renderer/lib/github/pullRequestRef";
import { parseSupersetPageUrl } from "renderer/lib/parseSupersetPageUrl";
import { parseWorkspaceLinkUrl } from "renderer/lib/parseWorkspaceLinkUrl";
import { electronTrpcClient } from "renderer/lib/trpc-client";
import type { RightPaneLinkTarget } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/providers/RightPaneLinkTargetProvider";
import type {
	OpenFile,
	PaneViewerData,
} from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/types";
import { openPagePaneInStore } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/utils/openPagePaneInStore";
import { openPullRequestPaneInStore } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/utils/openPullRequestPaneInStore";
import { openUrlInRightPane } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/utils/openUrlInRightPane";
import { openUrlInWorkspace } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/utils/openUrlInWorkspace";
import { PROTOCOL_SCHEME } from "shared/constants";
import type { StoreApi } from "zustand/vanilla";

/**
 * Everything a terminal link action needs to reach the rest of the app.
 * TerminalPane (modifier-click) and the pane context menu ("Open in") both
 * build this, so the two paths cannot drift apart.
 */
export interface TerminalLinkActionDeps {
	store: StoreApi<WorkspaceStore<PaneViewerData>>;
	onOpenFile: OpenFile;
	onRevealPath: (path: string, options?: { isDirectory?: boolean }) => void;
	openInExternalEditor: (
		path: string,
		position?: { line?: number; column?: number },
	) => void;
	revealInFinder: (path: string, options?: { isDirectory?: boolean }) => void;
	/** Worktree root, when known. Outside it, "reveal" degrades to Finder. */
	worktreePath: string | undefined;
	rightPane?: RightPaneLinkTarget | null;
}

function parseWorkspaceLink(url: string): string | null {
	return parseWorkspaceLinkUrl(url, {
		protocolScheme: PROTOCOL_SCHEME,
		webUrl: env.NEXT_PUBLIC_WEB_URL,
	});
}

export function isWorkspaceLink(url: string): boolean {
	return parseWorkspaceLink(url) !== null;
}

export function isAppDeepLink(url: string): boolean {
	try {
		return new URL(url).protocol === `${PROTOCOL_SCHEME}:`;
	} catch {
		return false;
	}
}

/**
 * The workspace a terminal click should switch to, or null to treat the link
 * as a URL. Only the primary button switches: xterm activates links on any
 * mouseup. The app's deep link opens on every such click; the web form only
 * on a plain click, so its modifier clicks keep their URL shortcuts.
 */
export function terminalWorkspaceLinkTarget(
	event: ModifierEvent & { button: number },
	url: string,
): string | null {
	if (event.button !== 0) return null;
	const workspaceId = parseWorkspaceLink(url);
	if (!workspaceId) return null;
	if (isAppDeepLink(url)) return workspaceId;
	const hasModifier = event.metaKey || event.ctrlKey || event.shiftKey;
	return hasModifier ? null : workspaceId;
}

/**
 * A bare pull request URL keeps its shortcuts (shift-click → system browser,
 * unbound plain click → PR pane); a plain click the user bound in URL links
 * follows that binding, as it does for every other URL. A web workspace link
 * keeps the same shift-click.
 */
export function terminalUrlLinkAction(
	event: ModifierEvent,
	url: string,
	getUrlAction: (event: ModifierEvent, url: string) => LinkAction | null,
): LinkAction | null {
	const withoutMeta = !event.metaKey && !event.ctrlKey;
	const isBarePullRequest =
		withoutMeta && pullRequestRefFromBareUrl(url) !== null;
	const isWebWorkspaceLink =
		withoutMeta && !isAppDeepLink(url) && parseWorkspaceLink(url) !== null;
	if ((isBarePullRequest || isWebWorkspaceLink) && event.shiftKey) {
		return "external";
	}
	const chosen = getUrlAction(event, url);
	if (chosen !== null) return chosen;
	return isBarePullRequest ? "pane" : null;
}

/**
 * Chat shows every pull request URL as a badge, so the badge opens the pane
 * even when the URL names a file or a comment; a modifier click reaches
 * GitHub, where that anchor still works. Terminals keep those deep links in
 * a browser pane: there the URL is all the reader sees.
 */
export function runChatPullRequestLink(
	deps: Pick<TerminalLinkActionDeps, "store" | "rightPane">,
	url: string,
	event: ModifierEvent,
	chosen?: LinkAction,
): boolean {
	const pullRequest = pullRequestRefFromUrl(url);
	if (!pullRequest) return false;
	const action =
		chosen ?? PULL_REQUEST_LINKS[tierFor(event, "2-tier")] ?? "pane";
	if (action === "external") openUrlExternally(url);
	else openPullRequestPane(deps, pullRequest, action);
	return true;
}

function openUrlExternally(url: string): void {
	electronTrpcClient.external.openUrl.mutate(url).catch((error) => {
		console.error("[v2 Terminal] Failed to open URL:", url, error);
	});
}

function openPullRequestPane(
	deps: Pick<TerminalLinkActionDeps, "store" | "rightPane">,
	pullRequest: PullRequestRef,
	action: Exclude<LinkAction, "external">,
): void {
	if (deps.rightPane && action !== "newTab") {
		deps.rightPane.reveal();
		openPullRequestPaneInStore(deps.rightPane.store, pullRequest);
		return;
	}
	openPullRequestPaneInStore(
		deps.store,
		pullRequest,
		action === "newTab" ? "tab" : "split",
	);
}

export function runUrlLinkAction(
	deps: Pick<TerminalLinkActionDeps, "store" | "rightPane">,
	url: string,
	action: LinkAction,
): void {
	if (action === "external") {
		openUrlExternally(url);
		return;
	}
	const pullRequest = pullRequestRefFromBareUrl(url);
	if (pullRequest) {
		openPullRequestPane(deps, pullRequest, action);
		return;
	}
	const pageSlug = parseSupersetPageUrl(url, env.NEXT_PUBLIC_WEB_URL);
	if (deps.rightPane && action !== "newTab") {
		deps.rightPane.reveal();
		if (pageSlug) {
			openPagePaneInStore(deps.rightPane.store, { slug: pageSlug }, "tab");
			return;
		}
		openUrlInRightPane(deps.rightPane.store, url);
		return;
	}
	if (pageSlug) {
		openPagePaneInStore(
			deps.store,
			{ slug: pageSlug },
			action === "newTab" ? "tab" : "split",
		);
		return;
	}
	openUrlInWorkspace({
		store: deps.store,
		target: action === "newTab" ? "new-tab" : "current-tab",
		url,
	});
}

export function runFileLinkAction(
	deps: TerminalLinkActionDeps,
	file: { path: string; row?: number; col?: number },
	action: LinkAction,
): void {
	if (action === "external") {
		deps.openInExternalEditor(file.path, {
			line: file.row,
			column: file.col,
		});
		return;
	}
	deps.onOpenFile(
		file.path,
		action === "newTab",
		file.row === undefined ? undefined : { line: file.row, column: file.col },
	);
}

export function runFolderLinkAction(
	deps: TerminalLinkActionDeps,
	path: string,
	intent: FolderLinkAction,
): void {
	if (intent === "external") {
		deps.openInExternalEditor(path);
		return;
	}
	if (intent === "finder") {
		deps.revealInFinder(path, { isDirectory: true });
		return;
	}
	deps.onRevealPath(path, { isDirectory: true });
}
