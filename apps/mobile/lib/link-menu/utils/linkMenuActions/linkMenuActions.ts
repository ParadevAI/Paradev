import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";
import * as Clipboard from "expo-clipboard";
import { Share } from "react-native";
import { env } from "@/lib/env";
import { openUrl } from "@/lib/open-url";
import { linkMenuTarget } from "../linkMenuTarget";

export type LinkKind = "web" | "file" | "other";

export interface LinkMenuAction {
	text: string;
	/** SF Symbol name; only the native iOS menu shows it. */
	icon: string;
	run: (url: string) => void;
}

const webAddress = (url: string) =>
	linkMenuTarget(url, env.EXPO_PUBLIC_WEB_URL).browserUrl ?? url;

/** What holding a link offers: copy it, and open or share it when it has a web address. */
export function linkMenuActions(kind: LinkKind): LinkMenuAction[] {
	const copy: LinkMenuAction = {
		text:
			kind === "file"
				? i18n._(msg({ message: "Copy Path" }))
				: i18n._(msg({ message: "Copy Link" })),
		icon: "doc.on.doc",
		run: (url) => void Clipboard.setStringAsync(url),
	};
	if (kind !== "web") return [copy];
	return [
		copy,
		{
			text: i18n._(msg({ message: "Open in Browser" })),
			icon: "safari",
			run: (url) => openUrl(webAddress(url)),
		},
		{
			text: i18n._(msg({ message: "Share" })),
			icon: "square.and.arrow.up",
			run: (url) => void Share.share({ message: webAddress(url) }),
		},
	];
}
