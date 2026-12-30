import type { Dev } from "@superset/chats-core";

const NAME_GOES_ON = /^[\p{L}\p{N}_-]/u;
const LEADING_MARKS = /^[\s,:;.!?–—-]+/u;

/** “@sol fix the export” is “fix the export” in a tab: every thread here is with a Dev. */
export function withoutAddressee(
	title: string,
	devs: readonly Pick<Dev, "name">[],
): string {
	for (const { name } of devs) {
		const mention = `@${name}`;
		if (!title.toLowerCase().startsWith(mention.toLowerCase())) continue;
		const rest = title.slice(mention.length);
		if (NAME_GOES_ON.test(rest)) continue;
		return rest.replace(LEADING_MARKS, "") || title;
	}
	return title;
}
