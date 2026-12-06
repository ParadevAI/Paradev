export interface WorkspaceSelectionState {
	projectId: string | null;
	selectedIds: string[];
	anchorId: string | null;
}

type WorkspaceSelectionMode = "toggle" | "range" | "add-range";

interface ApplyWorkspaceSelectionOptions {
	workspaceId: string;
	projectId: string;
	orderedWorkspaceIds: string[];
	mode: WorkspaceSelectionMode;
	/** Active route workspace, used as the implicit first selection/anchor. */
	activeWorkspaceId?: string | null;
}

export const EMPTY_WORKSPACE_SELECTION: WorkspaceSelectionState = {
	projectId: null,
	selectedIds: [],
	anchorId: null,
};

/**
 * The selection is always a subset of the visible ordered list: the provider
 * prunes ids the moment their rows leave `availableWorkspaceIds` (deleted,
 * pinned away, group collapsed). Ids missing from the ordered list are
 * therefore stale and dropped here rather than carried along invisibly.
 */
function selectedIdsInVisualOrder(
	orderedWorkspaceIds: string[],
	selectedIds: ReadonlySet<string>,
): string[] {
	return orderedWorkspaceIds.filter((id) => selectedIds.has(id));
}

function singleWorkspaceSelection(
	workspaceId: string,
	projectId: string,
): WorkspaceSelectionState {
	return {
		projectId,
		selectedIds: [workspaceId],
		anchorId: workspaceId,
	};
}

export function applyWorkspaceSelection(
	state: WorkspaceSelectionState,
	{
		workspaceId,
		projectId,
		orderedWorkspaceIds,
		mode,
		activeWorkspaceId,
	}: ApplyWorkspaceSelectionOptions,
): WorkspaceSelectionState {
	if (
		state.projectId !== projectId ||
		!orderedWorkspaceIds.includes(workspaceId)
	) {
		const activeIsInScope =
			activeWorkspaceId != null &&
			orderedWorkspaceIds.includes(activeWorkspaceId);
		if (!activeIsInScope || activeWorkspaceId === workspaceId) {
			return singleWorkspaceSelection(workspaceId, projectId);
		}
		return applyWorkspaceSelection(
			{
				projectId,
				selectedIds: [activeWorkspaceId],
				anchorId: activeWorkspaceId,
			},
			{ workspaceId, projectId, orderedWorkspaceIds, mode },
		);
	}

	if (mode === "toggle") {
		const selectedIds = new Set(state.selectedIds);
		if (selectedIds.has(workspaceId)) {
			selectedIds.delete(workspaceId);
		} else {
			selectedIds.add(workspaceId);
		}

		if (selectedIds.size === 0) return EMPTY_WORKSPACE_SELECTION;

		return {
			projectId,
			selectedIds: selectedIdsInVisualOrder(orderedWorkspaceIds, selectedIds),
			anchorId: workspaceId,
		};
	}

	const anchorIndex = state.anchorId
		? orderedWorkspaceIds.indexOf(state.anchorId)
		: -1;
	const workspaceIndex = orderedWorkspaceIds.indexOf(workspaceId);
	if (anchorIndex === -1 || workspaceIndex === -1) {
		if (mode === "add-range") {
			const selectedIds = new Set([...state.selectedIds, workspaceId]);
			return {
				projectId,
				selectedIds: selectedIdsInVisualOrder(orderedWorkspaceIds, selectedIds),
				anchorId: workspaceId,
			};
		}
		return singleWorkspaceSelection(workspaceId, projectId);
	}

	const rangeStart = Math.min(anchorIndex, workspaceIndex);
	const rangeEnd = Math.max(anchorIndex, workspaceIndex);
	const rangeIds = orderedWorkspaceIds.slice(rangeStart, rangeEnd + 1);
	const selectedIds =
		mode === "add-range"
			? new Set([...state.selectedIds, ...rangeIds])
			: new Set(rangeIds);

	return {
		projectId,
		selectedIds: selectedIdsInVisualOrder(orderedWorkspaceIds, selectedIds),
		anchorId: state.anchorId,
	};
}

export function workspaceSelectionModeFromModifiers({
	ctrlKey,
	metaKey,
	shiftKey,
}: {
	ctrlKey: boolean;
	metaKey: boolean;
	shiftKey: boolean;
}): WorkspaceSelectionMode | null {
	const additiveModifier = ctrlKey || metaKey;
	if (shiftKey) return additiveModifier ? "add-range" : "range";
	return additiveModifier ? "toggle" : null;
}

/**
 * Cmd/Ctrl+A extends an existing selection to its whole lane. Text fields
 * keep the shortcut, and an open dialog or menu blocks it.
 */
export function shouldSelectAllWorkspaces({
	key,
	ctrlKey,
	metaKey,
	shiftKey,
	altKey,
	target,
	hasOpenOverlay,
}: {
	key: string;
	ctrlKey: boolean;
	metaKey: boolean;
	shiftKey: boolean;
	altKey: boolean;
	target: EventTarget | null;
	hasOpenOverlay: boolean;
}): boolean {
	if (key.toLowerCase() !== "a" || !(ctrlKey || metaKey)) return false;
	if (shiftKey || altKey || hasOpenOverlay) return false;
	if (!(target instanceof Element)) return true;
	return (
		target.closest(
			'input, textarea, select, [contenteditable]:not([contenteditable="false"])',
		) === null
	);
}

export const WORKSPACE_SELECTION_SURFACE_ATTRIBUTE =
	"data-workspace-selection-surface";

const SELECTION_KEEPING_TARGETS =
	'button, a, input, textarea, [role="button"], [role="toolbar"], [role="menu"]';

/** A plain click on empty sidebar space drops the selection. */
export function shouldClearWorkspaceSelectionOnClick({
	hasModifier,
	target,
}: {
	hasModifier: boolean;
	target: EventTarget | null;
}): boolean {
	if (hasModifier || !(target instanceof Element)) return false;
	if (!target.closest(`[${WORKSPACE_SELECTION_SURFACE_ATTRIBUTE}]`)) {
		return false;
	}
	return target.closest(SELECTION_KEEPING_TARGETS) === null;
}

export function shouldClearWorkspaceSelectionOnEscape({
	key,
	defaultPrevented,
	fromTransientSurface,
}: {
	key: string;
	defaultPrevented: boolean;
	fromTransientSurface: boolean;
}): boolean {
	return key === "Escape" && !defaultPrevented && !fromTransientSurface;
}
