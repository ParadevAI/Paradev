import { msg } from "@lingui/core/macro";
import type { ComposerCloudSettings } from "@superset/composer";
import { i18n } from "@superset/i18n";

/** The composer's cloud icon: a dot when something is changed, and the values for a screen reader. */
export function cloudSettingsControl({
	branch,
	sizeName,
	changed,
}: {
	/** Null until the environment is known. */
	branch: string | null;
	/** Null until the sizes load. */
	sizeName: string | null;
	changed: boolean;
}): ComposerCloudSettings {
	const values =
		branch === null
			? i18n._(msg({ message: "Cloud settings" }))
			: sizeName === null
				? i18n._(msg({ message: `Cloud settings: branch ${branch}` }))
				: i18n._(
						msg({
							message: `Cloud settings: branch ${branch}, size ${sizeName}`,
						}),
					);
	return {
		changed,
		label: changed ? i18n._(msg({ message: `${values}, changed` })) : values,
	};
}
