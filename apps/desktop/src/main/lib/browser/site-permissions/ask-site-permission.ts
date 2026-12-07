import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";
import { BrowserWindow, dialog } from "electron";
import type { PromptSubject, SitePermission } from "./decide-site-permission";

export type PromptAnswer = "allow" | "deny";

export interface PromptResult {
	answer: PromptAnswer;
	remember: boolean;
	dismissed: boolean;
}

const MAX_SHOWN_URL_LENGTH = 200;

function hostWindowFor(contents: Electron.WebContents): BrowserWindow | null {
	const owner = BrowserWindow.fromWebContents(contents);
	if (owner) return owner;
	return (
		BrowserWindow.getAllWindows().find((window) =>
			window.contentView.children.some(
				(view) =>
					"webContents" in view &&
					(view as Electron.WebContentsView).webContents === contents,
			),
		) ?? null
	);
}

function sitePermissionMessage(
	permission: SitePermission,
	origin: string,
): string {
	switch (permission) {
		case "microphone":
			return i18n._(msg({ message: `${origin} wants to use your microphone` }));
		case "clipboard-read":
			return i18n._(msg({ message: `${origin} wants to see text you copied` }));
		case "geolocation":
			return i18n._(msg({ message: `${origin} wants to know your location` }));
		case "notifications":
			return i18n._(msg({ message: `${origin} wants to show notifications` }));
	}
}

function promptText(
	subject: PromptSubject,
	externalUrl: string | undefined,
): { message: string; detail?: string } {
	if (subject.kind === "openExternal") {
		const origin = subject.topOrigin;
		const url = (externalUrl ?? "").slice(0, MAX_SHOWN_URL_LENGTH);
		return {
			message: i18n._(msg({ message: `${origin} wants to open another app` })),
			detail: i18n._(msg({ message: `Link: ${url}` })),
		};
	}
	const message = sitePermissionMessage(
		subject.permission,
		subject.frameOrigin,
	);
	if (subject.frameOrigin === subject.topOrigin) return { message };
	const topOrigin = subject.topOrigin;
	return {
		message,
		detail: i18n._(
			msg({
				message: `It is embedded in ${topOrigin}. Your answer applies only while this page is open.`,
			}),
		),
	};
}

export async function askSitePermission({
	contents,
	subject,
	externalUrl,
	signal,
}: {
	contents: Electron.WebContents;
	subject: PromptSubject;
	externalUrl?: string;
	signal: AbortSignal;
}): Promise<PromptResult> {
	const rememberable = subject.kind === "site" && subject.rememberable;
	const { message, detail } = promptText(subject, externalUrl);
	const options: Electron.MessageBoxOptions = {
		type: "question",
		buttons: [
			i18n._(msg({ message: "Allow" })),
			i18n._(msg({ message: "Don't allow" })),
		],
		defaultId: 1,
		cancelId: 1,
		message,
		detail,
		signal,
		...(rememberable
			? {
					checkboxLabel: i18n._(msg({ message: "Remember this decision" })),
					checkboxChecked: false,
				}
			: {}),
	};
	const window = hostWindowFor(contents);
	const { response, checkboxChecked } = window
		? await dialog.showMessageBox(window, options)
		: await dialog.showMessageBox(options);
	if (signal.aborted)
		return { answer: "deny", remember: false, dismissed: true };
	return {
		answer: response === 0 ? "allow" : "deny",
		remember: rememberable && checkboxChecked,
		dismissed: false,
	};
}
