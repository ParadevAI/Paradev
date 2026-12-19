import {
	boolean,
	CLIError,
	positional,
	string,
	table,
} from "@superset/cli-framework";
import {
	MAX_PAGE_STORAGE_KEY_LENGTH,
	type PageStorageReadback,
} from "@superset/shared/page-storage";
import { pagesStorage } from "@superset/tools/operations/pages/storage";
import { pagesStorageRemove } from "@superset/tools/operations/pages/storage-remove";
import { pagesStorageSet } from "@superset/tools/operations/pages/storage-set";
import { command } from "../../../lib/command";
import { runOperation } from "../../../lib/tool-context";
import { pageRefFromArg } from "../pageRef";
import { parseStorageValue, storageScope, storageTools } from "../storageTools";

function printable(text: string): string {
	return text.replace(
		/\p{Cc}/gu,
		(char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
	);
}

export function displayStorage(data: PageStorageReadback): string {
	if ("keys" in data) {
		if (data.keys.length === 0) return "This page has no stored records.";
		return table(
			data.keys.map((row) => ({
				key: printable(row.key),
				scope: row.scope,
				records: row.records,
				updated: new Date(row.updatedAt).toLocaleString(),
			})),
			["key", "scope", "records", "updated"],
			["KEY", "SCOPE", "RECORDS", "UPDATED"],
			[MAX_PAGE_STORAGE_KEY_LENGTH, 8, 8, 24],
		);
	}
	if (data.records.length === 0) return `No records for key "${data.key}".`;
	return table(
		data.records.map((row) => ({
			name: printable(row.name),
			value: printable(JSON.stringify(row.value)),
			updated: new Date(row.updatedAt).toLocaleString(),
		})),
		["name", "value", "updated"],
		["NAME", "VALUE", "UPDATED"],
		[24, 60, 24],
	);
}

export default command({
	description:
		"Read or write a page's storage: keys, every slot of one key, or one value",
	args: [positional("page").required().desc("Page id or slug")],
	options: {
		key: string().desc("The key to read or write"),
		scope: string().desc("slot (default), private, or shared"),
		set: string().desc("Store this JSON value under --key"),
		remove: boolean().desc("Remove your value under --key"),
	},
	run: async ({ ctx, args, options }) => {
		const scope = storageScope(options.scope);
		const ref = pageRefFromArg(args.page as string);
		if (options.set === undefined && !options.remove) {
			return runOperation(
				pagesStorage,
				{ ...ref, key: options.key, scope },
				storageTools(ctx),
			);
		}
		if (!options.key) {
			throw new CLIError("--set and --remove need --key");
		}
		if (options.set !== undefined && options.remove) {
			throw new CLIError("Pass --set or --remove, not both");
		}
		if (options.remove) {
			return runOperation(
				pagesStorageRemove,
				{ ...ref, key: options.key, scope },
				storageTools(ctx),
			);
		}
		return runOperation(
			pagesStorageSet,
			{
				...ref,
				key: options.key,
				value: parseStorageValue(options.set as string, "--set"),
				scope,
			},
			storageTools(ctx),
		);
	},
	display: (data) =>
		"ok" in (data as object)
			? "Saved."
			: displayStorage(data as PageStorageReadback),
});
