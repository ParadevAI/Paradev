import { session } from "electron";
import { APP_PARTITION, BROWSER_PARTITION } from "shared/constants";
import { isPaneViewContents, paneViews } from "../pane-views";
import { askSitePermission, type PromptResult } from "./ask-site-permission";
import {
	decideAppPermission,
	decideSitePermission,
	originOf,
	type PageAnswer,
	type PermissionAsk,
	type PromptSubject,
	promptKey,
} from "./decide-site-permission";
import { sitePermissionStore } from "./site-permission-store";

interface OpenPrompt {
	key: string;
	settled: Promise<boolean>;
}

const pageAnswers = new Map<number, Map<string, PageAnswer>>();
const navigationCounts = new Map<number, number>();
const openPrompts = new Map<number, OpenPrompt>();
const watchedContents = new Set<number>();

const NO_ANSWERS: ReadonlyMap<string, PageAnswer> = new Map();

function isDocumentNavigation(
	details: Electron.Event<Electron.WebContentsDidStartNavigationEventParams>,
): boolean {
	return details.isMainFrame && !details.isSameDocument;
}

function watchContents(contents: Electron.WebContents): void {
	const id = contents.id;
	if (watchedContents.has(id)) return;
	watchedContents.add(id);
	contents.on("did-start-navigation", (details) => {
		if (isDocumentNavigation(details)) {
			navigationCounts.set(id, navigationCountOf(contents) + 1);
		}
	});
	contents.on("did-navigate", () => {
		navigationCounts.set(id, navigationCountOf(contents) + 1);
		pageAnswers.delete(id);
	});
	contents.once("destroyed", () => {
		pageAnswers.delete(id);
		navigationCounts.delete(id);
		openPrompts.delete(id);
		watchedContents.delete(id);
	});
}

function navigationCountOf(contents: Electron.WebContents): number {
	return navigationCounts.get(contents.id) ?? 0;
}

function topOriginOf(contents: Electron.WebContents): string | null {
	try {
		return originOf(contents.mainFrame?.url);
	} catch {
		return null;
	}
}

async function settlePrompt(
	contents: Electron.WebContents,
	subject: PromptSubject,
	{ answer, remember, dismissed }: PromptResult,
	navigationCount: number,
): Promise<boolean> {
	if (dismissed) return false;
	if (remember && subject.kind === "site") {
		try {
			await sitePermissionStore.set(
				subject.topOrigin,
				subject.permission,
				answer === "allow" ? "allow" : "block",
			);
			return answer === "allow";
		} catch (error) {
			console.error("[site-permissions] Failed to save choice:", error);
		}
	}
	if (
		!contents.isDestroyed() &&
		navigationCountOf(contents) === navigationCount
	) {
		const answers = pageAnswers.get(contents.id) ?? new Map();
		if (subject.kind === "site" || answer === "deny") {
			answers.set(promptKey(subject), answer);
		}
		pageAnswers.set(contents.id, answers);
	}
	return answer === "allow";
}

function startPrompt(
	contents: Electron.WebContents,
	subject: PromptSubject,
	externalUrl: string | undefined,
	navigationCount: number,
): Promise<boolean> {
	const id = contents.id;
	const controller = new AbortController();
	const abort = () => controller.abort();
	const onNavigation = (
		details: Electron.Event<Electron.WebContentsDidStartNavigationEventParams>,
	) => {
		if (isDocumentNavigation(details)) abort();
	};
	contents.on("did-start-navigation", onNavigation);
	contents.on("did-navigate", abort);
	contents.once("destroyed", abort);
	const settled = askSitePermission({
		contents,
		subject,
		externalUrl,
		signal: controller.signal,
	})
		.finally(() => {
			if (contents.isDestroyed()) return;
			contents.off("did-start-navigation", onNavigation);
			contents.off("did-navigate", abort);
			contents.off("destroyed", abort);
		})
		.then((result) => settlePrompt(contents, subject, result, navigationCount))
		.finally(() => {
			if (openPrompts.get(id)?.settled === settled) openPrompts.delete(id);
		});
	openPrompts.set(id, { key: promptKey(subject), settled });
	return settled;
}

function isOnScreen(contents: Electron.WebContents | null): boolean {
	return (
		!contents || !isPaneViewContents(contents) || paneViews.isShown(contents)
	);
}

function decide(contents: Electron.WebContents | null, ask: PermissionAsk) {
	return decideSitePermission({
		ask,
		onScreen: isOnScreen(contents),
		storedGrants: ask.topOrigin
			? sitePermissionStore.grantsFor(ask.topOrigin)
			: undefined,
		pageAnswers: (contents && pageAnswers.get(contents.id)) ?? NO_ANSWERS,
	});
}

async function resolveRequest(
	contents: Electron.WebContents,
	ask: PermissionAsk,
	externalUrl: string | undefined,
): Promise<boolean> {
	const navigationCount = navigationCountOf(contents);
	for (;;) {
		if (
			contents.isDestroyed() ||
			navigationCountOf(contents) !== navigationCount
		) {
			return false;
		}
		const decision = decide(contents, ask);
		if (decision.kind !== "prompt") return decision.kind === "allow";
		const open = openPrompts.get(contents.id);
		if (!open) {
			return startPrompt(
				contents,
				decision.subject,
				externalUrl,
				navigationCount,
			);
		}
		const sharesOpenPrompt =
			decision.subject.kind === "site" &&
			open.key === promptKey(decision.subject);
		if (sharesOpenPrompt) return open.settled;
		await open.settled.catch(() => false);
	}
}

function mediaTypesOf(mediaType: string | undefined): string[] {
	return mediaType === "audio" || mediaType === "video" ? [mediaType] : [];
}

function installPaneHandlers(ses: Electron.Session): void {
	ses.setPermissionRequestHandler((contents, permission, callback, details) => {
		const ask: PermissionAsk = {
			permission,
			mediaTypes: "mediaTypes" in details ? (details.mediaTypes ?? []) : [],
			topOrigin: topOriginOf(contents),
			frameOrigin: originOf(details.requestingUrl),
		};
		const decision = decide(contents, ask);
		if (decision.kind !== "prompt") {
			callback(decision.kind === "allow");
			return;
		}
		watchContents(contents);
		const externalUrl =
			"externalURL" in details ? details.externalURL : undefined;
		resolveRequest(contents, ask, externalUrl).then(
			callback,
			(error: unknown) => {
				console.error("[site-permissions] Prompt failed:", error);
				callback(false);
			},
		);
	});
	ses.setPermissionCheckHandler(
		(contents, permission, requestingOrigin, details) => {
			const frameOrigin = originOf(requestingOrigin);
			const topOrigin = contents
				? topOriginOf(contents)
				: (originOf(details.embeddingOrigin) ?? frameOrigin);
			const decision = decide(contents, {
				permission,
				mediaTypes: mediaTypesOf(details.mediaType),
				topOrigin,
				frameOrigin,
			});
			return decision.kind === "allow";
		},
	);
	ses.setDevicePermissionHandler(() => false);
}

function isAppDocument(
	contents: Electron.WebContents | null,
	isMainFrame: boolean,
): boolean {
	return Boolean(contents) && contents?.getType() === "window" && isMainFrame;
}

function installAppHandlers(ses: Electron.Session): void {
	ses.setPermissionRequestHandler((contents, permission, callback, details) => {
		callback(
			decideAppPermission({
				permission,
				mediaTypes: "mediaTypes" in details ? (details.mediaTypes ?? []) : [],
				isAppDocument: isAppDocument(contents, details.isMainFrame),
			}),
		);
	});
	ses.setPermissionCheckHandler((contents, permission, _origin, details) =>
		decideAppPermission({
			permission,
			mediaTypes: mediaTypesOf(details.mediaType),
			isAppDocument: isAppDocument(contents, details.isMainFrame),
		}),
	);
	ses.setDevicePermissionHandler(() => false);
}

export async function installPermissionHandlers(): Promise<void> {
	installAppHandlers(session.defaultSession);
	installAppHandlers(session.fromPartition(APP_PARTITION));
	try {
		await sitePermissionStore.init();
	} catch (error) {
		console.error("[site-permissions] Failed to load saved choices:", error);
	}
	installPaneHandlers(session.fromPartition(BROWSER_PARTITION));
	sitePermissionStore.on("removed", (origin: string, permission: string) => {
		for (const answers of pageAnswers.values()) {
			for (const key of answers.keys()) {
				if (key.startsWith(`${permission} ${origin} `)) answers.delete(key);
			}
		}
	});
}
