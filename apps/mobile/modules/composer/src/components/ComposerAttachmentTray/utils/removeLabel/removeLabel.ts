import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";

export function removeLabel(name: string | undefined): string {
	return name
		? i18n._(msg({ message: `Remove ${name}` }))
		: i18n._(msg({ message: "Remove image" }));
}
