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
	result: Promise<PromptResult>;
}

const pageAnswers = new Map<number, Map<string, PageAnswer>>();
const openPrompts = new Map<number, OpenPrompt>();
const watchedContents = new Set<number>();

const NO_ANSWERS: ReadonlyMap<string, PageAnswer> = new Map();

function watchContents(contents: Electron.WebContents): void {
	const id = contents.id;
	if (watchedContents.has(id)) return;
	watchedContents.add(id);
	contents.on("did-navigate", () => pageAnswers.delete(id));
	contents.once("destroyed", () => {
		pageAnswers.delete(id);
		openPrompts.delete(id);
		watchedContents.delete(id);
	});
}

function topOriginOf(contents: Electron.WebContents): string | null {
	try {
		return originOf(contents.mainFrame?.url);
	} catch {
		return null;
	}
}

function openPrompt(
	contents: Electron.WebContents,
	subject: PromptSubject,
	externalUrl: string | undefined,
): Promise<PromptResult> | null {
	const key = promptKey(subject);
	const open = openPrompts.get(contents.id);
	if (open) return open.key === key ? open.result : null;

	const controller = new AbortController();
	const abort = () => controller.abort();
	const onNavigation = (
		details: Electron.Event<Electron.WebContentsDidStartNavigationEventParams>,
	) => {
		if (details.isMainFrame && !details.isSameDocument) abort();
	};
	contents.on("did-start-navigation", onNavigation);
	contents.once("destroyed", abort);
	const result = askSitePermission({
		contents,
		subject,
		externalUrl,
		signal: controller.signal,
	}).finally(() => {
		openPrompts.delete(contents.id);
		if (contents.isDestroyed()) return;
		contents.off("did-start-navigation", onNavigation);
		contents.off("destroyed", abort);
	});
	openPrompts.set(contents.id, { key, result });
	return result;
}

async function settlePrompt(
	contents: Electron.WebContents,
	subject: PromptSubject,
	externalUrl: string | undefined,
): Promise<boolean> {
	const prompt = openPrompt(contents, subject, externalUrl);
	if (!prompt) return false;
	const { answer, remember, dismissed } = await prompt;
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
	if (!contents.isDestroyed()) {
		const answers = pageAnswers.get(contents.id) ?? new Map();
		if (subject.kind === "site" || answer === "deny") {
			answers.set(promptKey(subject), answer);
		}
		pageAnswers.set(contents.id, answers);
	}
	return answer === "allow";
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

function mediaTypesOf(mediaType: string | undefined): string[] {
	return mediaType === "audio" || mediaType === "video" ? [mediaType] : [];
}

function installPaneHandlers(ses: Electron.Session): void {
	ses.setPermissionRequestHandler((contents, permission, callback, details) => {
		const decision = decide(contents, {
			permission,
			mediaTypes: "mediaTypes" in details ? (details.mediaTypes ?? []) : [],
			topOrigin: topOriginOf(contents),
			frameOrigin: originOf(details.requestingUrl),
		});
		if (decision.kind !== "prompt") {
			callback(decision.kind === "allow");
			return;
		}
		watchContents(contents);
		const externalUrl =
			"externalURL" in details ? details.externalURL : undefined;
		settlePrompt(contents, decision.subject, externalUrl).then(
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
