import { createContext } from "react";
import { formSheetIsCard } from "./formSheetIsCard";

export interface SeeThroughOptions {
	presentation?: string;
	sheetAllowedDetents?: readonly number[] | "fitToContents";
}

/** A transparent modal, or a form sheet that can rest below full height or shows as an iPad card. */
export function isSeeThrough(options: SeeThroughOptions | undefined): boolean {
	if (
		options?.presentation === "transparentModal" ||
		options?.presentation === "containedTransparentModal"
	) {
		return true;
	}
	if (options?.presentation !== "formSheet") return false;
	if (formSheetIsCard) return true;
	const detents = options.sheetAllowedDetents ?? [1.0];
	return detents === "fitToContents" || detents.some((detent) => detent < 1);
}

/** The focused route and each route below it that only see-through screens cover. */
export function visibleRouteKeys(
	state: { index: number; routes: readonly { key: string }[] },
	optionsOf: (key: string) => SeeThroughOptions | undefined,
): string[] {
	const keys: string[] = [];
	for (let index = state.index; index >= 0; index--) {
		const key = state.routes[index]?.key;
		if (!key) break;
		keys.push(key);
		if (!isSeeThrough(optionsOf(key))) break;
	}
	return keys;
}

/** Visible route keys of the nearest stack that sets them. Null outside one. */
export const VisibleRoutesContext = createContext<ReadonlySet<string> | null>(
	null,
);
