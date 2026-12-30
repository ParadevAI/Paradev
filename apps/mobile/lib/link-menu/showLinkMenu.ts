import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";
import { bareWebUrl } from "@superset/shared/bare-web-url";
import * as Clipboard from "expo-clipboard";
import { Share } from "react-native";
import { showActionSheet } from "@/lib/action-sheet";
import { appLinkFromUrl } from "@/lib/app-links";
import { env } from "@/lib/env";
import { fileReferenceFromUrl } from "@/lib/file-links";
import { openUrl } from "@/lib/open-url";

/** What holding a link offers: copy it, and open or share it when it has a web address. */
export function showLinkMenu(url: string) {
	const browserUrl =
		appLinkFromUrl(url, env.EXPO_PUBLIC_WEB_URL)?.webUrl ??
		(/^https?:/i.test(url) ? url : bareWebUrl(url));
	const isFile = !browserUrl && fileReferenceFromUrl(url) !== null;
	const actions = [
		{
			label: isFile
				? i18n._(msg({ message: "Copy Path" }))
				: i18n._(msg({ message: "Copy Link" })),
			run: () => void Clipboard.setStringAsync(url),
		},
		...(browserUrl
			? [
					{
						label: i18n._(msg({ message: "Open in Browser" })),
						run: () => openUrl(browserUrl),
					},
					{
						label: i18n._(msg({ message: "Share" })),
						run: () => void Share.share({ message: browserUrl }),
					},
				]
			: []),
	];
	showActionSheet(
		{
			options: [
				...actions.map((action) => action.label),
				i18n._(msg({ message: "Cancel" })),
			],
			cancelButtonIndex: actions.length,
		},
		(index) => actions[index]?.run(),
	);
}
