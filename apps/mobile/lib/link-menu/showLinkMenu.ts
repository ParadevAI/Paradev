import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";
import { showActionSheet } from "@/lib/action-sheet";
import { env } from "@/lib/env";
import { linkMenuActions } from "./utils/linkMenuActions";
import { linkMenuTarget } from "./utils/linkMenuTarget";

/** The link menu where the text view has no native one. */
export function showLinkMenu(url: string) {
	const { browserUrl, isFile } = linkMenuTarget(url, env.EXPO_PUBLIC_WEB_URL);
	const actions = linkMenuActions(
		browserUrl ? "web" : isFile ? "file" : "other",
	);
	showActionSheet(
		{
			options: [
				...actions.map((action) => action.text),
				i18n._(msg({ message: "Cancel" })),
			],
			cancelButtonIndex: actions.length,
		},
		(index) => actions[index]?.run(url),
	);
}
