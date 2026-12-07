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
const documentGenerations = new Map<number, number>();
const openPrompts = new Map<number, OpenPrompt>();
const watchedContents = new Set<number>();

const NO_ANSWERS: ReadonlyMap<string, PageAnswer> = new Map();

function watchContents(contents: Electron.WebContents): void {
	const id = contents.id;
	if (watchedContents.has(id)) return;
	watchedContents.add(id);
	contents.on("did-navigate", () => {
		pageAnswers.delete(id);
		documentGenerations.set(id, generationOf(contents) + 1);
	});
	contents.once("destroyed", () => {
		pageAnswers.delete(id);
		documentGenerations.delete(id);
		openPrompts.delete(id);
		watchedContents.delete(id);
	});
}

function generationOf(contents: Electron.WebContents): number {
	return documentGenerations.get(contents.id) ?? 0;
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
): Promise<PromptResult> {
	const key = promptKey(subject);
	const open = openPrompts.get(contents.id);
	if (open?.key === key) return open.result;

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
	generation: number,
): Promise<boolean> {
	const { answer, remember, dismissed } = await openPrompt(
		contents,
		subject,
		externalUrl,
	);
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
	if (!contents.isDestroyed() && generationOf(contents) === generation) {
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

async function resolveRequest(
	contents: Electron.WebContents,
	ask: PermissionAsk,
	externalUrl: string | undefined,
): Promise<boolean> {
	const generation = generationOf(contents);
	for (;;) {
		if (contents.isDestroyed() || generationOf(contents) !== generation) {
			return false;
		}
		const decision = decide(contents, ask);
		if (decision.kind !== "prompt") return decision.kind === "allow";
		const open = openPrompts.get(contents.id);
		if (open && open.key !== promptKey(decision.subject)) {
			await open.result.catch(() => undefined);
			continue;
		}
		return settlePrompt(contents, decision.subject, externalUrl, generation);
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
