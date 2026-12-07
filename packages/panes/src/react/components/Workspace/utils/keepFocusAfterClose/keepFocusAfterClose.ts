import type { StoreApi } from "zustand/vanilla";
import type { WorkspaceStore } from "../../../../../core/store";

/** Call as a pane closes: if that drops focus to the body, focus the pane that is active after it. */
export function keepFocusAfterClose<TData>(
	store: StoreApi<WorkspaceStore<TData>>,
) {
	const focused = document.activeElement;
	if (!(focused instanceof HTMLElement) || focused === document.body) return;
	const rescue = () => {
		const active = document.activeElement;
		if (active && active !== document.body) return;
		const state = store.getState();
		const paneId = state.getActiveTab()?.activePaneId;
		if (paneId) state.focusPane(paneId, { onlyIfNothingFocused: true });
	};
	requestAnimationFrame(() => {
		const inOpenDialog =
			document.activeElement === focused &&
			focused.closest("[role='dialog'], [role='alertdialog']");
		if (!inOpenDialog) return rescue();
		// A confirm dialog keeps its button focused until its exit animation ends.
		focused.addEventListener(
			"focusout",
			(event) => {
				if (!event.relatedTarget) requestAnimationFrame(rescue);
			},
			{ once: true },
		);
	});
}
