import type { Decorator } from "@storybook/react-vite";
import {
	Columns2Icon,
	FileCodeIcon,
	GlobeIcon,
	TerminalIcon,
	XIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { DndProvider, type DndProviderProps } from "react-dnd";
import type { StoreApi } from "zustand/vanilla";
import { createWorkspaceStore, type WorkspaceStore } from "../../../core/store";
import type {
	LayoutNode,
	Pane,
	SplitDirection,
	Tab,
	WorkspaceState,
} from "../../../types";
import { PaneAppearanceContext } from "../../hooks/usePaneAppearance";
import { PaneAreaFocusedContext } from "../../hooks/usePaneAreaFocused";
import type {
	PaneActionConfig,
	PaneRegistry,
	RendererContext,
	WorkspaceProps,
} from "../../types";
import { Workspace } from "./Workspace";

export interface StoryPaneData {
	title: string;
	lines: string[];
}

export type StoryPaneKind = "terminal" | "file" | "browser";

const STORY_CREATED_AT = Date.UTC(2026, 0, 12, 9, 30);

type DndBackendFactory = Extract<
	DndProviderProps<unknown, unknown>,
	{ backend: unknown }
>["backend"];

const disconnect = () => {};

// The HTML5 backend is not a dependency of this package. Stories do not drag, so nothing is connected.
const inertDndBackend: DndBackendFactory = () => ({
	setup: () => {},
	teardown: () => {},
	connectDragSource: () => disconnect,
	connectDragPreview: () => disconnect,
	connectDropTarget: () => disconnect,
	profile: () => ({}),
});

export const withPaneContexts: Decorator = (Story, { parameters }) => (
	<DndProvider backend={inertDndBackend}>
		<PaneAppearanceContext.Provider
			value={parameters.paneAppearance ?? "default"}
		>
			<PaneAreaFocusedContext.Provider
				value={parameters.paneAreaFocused ?? true}
			>
				<Story />
			</PaneAreaFocusedContext.Provider>
		</PaneAppearanceContext.Provider>
	</DndProvider>
);

function PanePlaceholder({ data }: { data: StoryPaneData }) {
	return (
		<div className="flex min-h-0 min-w-0 flex-1 flex-col gap-1 overflow-auto p-3 font-mono text-xs text-muted-foreground">
			{data.lines.map((line, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: fixture lines never reorder and can repeat
				<span key={index} className="whitespace-pre">
					{line}
				</span>
			))}
		</div>
	);
}

const KIND_ICONS: Record<StoryPaneKind, typeof TerminalIcon> = {
	terminal: TerminalIcon,
	file: FileCodeIcon,
	browser: GlobeIcon,
};

function definition(kind: StoryPaneKind): PaneRegistry<StoryPaneData>[string] {
	const Icon = KIND_ICONS[kind];
	return {
		renderPane: ({ pane }) => <PanePlaceholder data={pane.data} />,
		getTitle: (pane) => pane.data.title,
		getIcon: () => <Icon className="size-3.5" />,
	};
}

export const storyRegistry: PaneRegistry<StoryPaneData> = {
	terminal: definition("terminal"),
	file: definition("file"),
	browser: definition("browser"),
};

export const keepAliveRegistry: PaneRegistry<StoryPaneData> = {
	terminal: { ...definition("terminal"), keepAlive: true },
	file: { ...definition("file"), keepAlive: true },
	browser: { ...definition("browser"), keepAlive: true },
};

export function pane(
	id: string,
	kind: string,
	title: string,
	lines: string[],
): Pane<StoryPaneData> {
	return { id, kind, data: { title, lines } };
}

export const PANES = {
	dev: pane("pane-dev", "terminal", "bun dev", [
		"$ bun dev",
		"desktop: ready in 812 ms",
		"api: listening on http://localhost:3001",
	]),
	tests: pane("pane-tests", "terminal", "bun test", [
		"$ bun test packages/panes",
		"142 pass, 0 fail",
	]),
	store: pane("pane-store", "file", "store.ts", [
		"export function createWorkspaceStore<TData>(",
		"\toptions?: CreateWorkspaceStoreOptions<TData>,",
		"): StoreApi<WorkspaceStore<TData>> {",
	]),
	preview: pane("pane-preview", "browser", "localhost:3000", [
		"http://localhost:3000/dashboard",
		"Dashboard preview",
	]),
	longTitle: pane(
		"pane-long-title",
		"file",
		"apps/desktop/src/renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/components/RightPaneArea/RightPaneArea.tsx",
		["export function RightPaneArea() {"],
	),
} satisfies Record<string, Pane<StoryPaneData>>;

export function leaf(source: Pane<StoryPaneData>): LayoutNode {
	return { type: "pane", paneId: source.id };
}

export function split(
	direction: SplitDirection,
	first: LayoutNode,
	second: LayoutNode,
	splitPercentage?: number,
): LayoutNode {
	return { type: "split", direction, first, second, splitPercentage };
}

export function tab(
	id: string,
	panes: [Pane<StoryPaneData>, ...Pane<StoryPaneData>[]],
	options: {
		layout?: LayoutNode;
		activePaneId?: string;
		titleOverride?: string;
	} = {},
): Tab<StoryPaneData> {
	return {
		id,
		titleOverride: options.titleOverride,
		createdAt: STORY_CREATED_AT,
		activePaneId: options.activePaneId ?? panes[0].id,
		layout: options.layout ?? leaf(panes[0]),
		panes: Object.fromEntries(panes.map((entry) => [entry.id, entry])),
	};
}

export function workspaceState(
	tabs: Tab<StoryPaneData>[],
	activeTabId: string | null = tabs[0]?.id ?? null,
): WorkspaceState<StoryPaneData> {
	return { version: 1, tabs, activeTabId };
}

export const singlePaneState = workspaceState([tab("tab-dev", [PANES.dev])]);

export const sideBySideState = workspaceState([
	tab("tab-dev", [PANES.dev, PANES.store], {
		layout: split("horizontal", leaf(PANES.dev), leaf(PANES.store)),
	}),
]);

export const nestedSplitState = workspaceState([
	tab("tab-dev", [PANES.store, PANES.dev, PANES.tests], {
		layout: split(
			"horizontal",
			leaf(PANES.store),
			split("vertical", leaf(PANES.dev), leaf(PANES.tests)),
			60,
		),
		activePaneId: PANES.dev.id,
	}),
]);

export const devTab = tab("tab-dev", [PANES.dev]);

export const severalTabs: Tab<StoryPaneData>[] = [
	devTab,
	tab("tab-store", [PANES.store]),
	tab("tab-preview", [PANES.preview]),
	tab("tab-tests", [PANES.tests]),
];

export const severalTabsState = workspaceState(severalTabs, "tab-store");

export const emptyState = workspaceState([]);

export const longTitleState = workspaceState([
	tab("tab-long-title", [PANES.longTitle, PANES.dev], {
		layout: split("horizontal", leaf(PANES.longTitle), leaf(PANES.dev), 35),
	}),
]);

export const manyTabs: Tab<StoryPaneData>[] = [
	"layout.tsx",
	"page.tsx",
	"Workspace.tsx",
	"TabBar.tsx",
	"TabItem.tsx",
	"Pane.tsx",
	"PaneHeader.tsx",
	"store.ts",
	"transfer.ts",
	"utils.ts",
	"types.ts",
	"index.ts",
	"constants.ts",
	"README.md",
].map((title) =>
	tab(`tab-${title}`, [pane(`pane-${title}`, "file", title, [`// ${title}`])]),
);

export function storyPaneActions(
	onAction: (key: string, paneId: string) => void = () => {},
): PaneActionConfig<StoryPaneData>[] {
	return [
		{
			key: "split",
			icon: <Columns2Icon className="size-3.5" />,
			tooltip: "Split pane",
			onClick: (context) => {
				onAction("split", context.pane.id);
				context.actions.split("right", {
					id: `${context.pane.id}-split-${crypto.randomUUID()}`,
					kind: "terminal",
					data: { title: "zsh", lines: ["$ git status"] },
				});
			},
		},
		{
			key: "close",
			icon: <XIcon className="size-3.5" />,
			tooltip: "Close pane",
			onClick: (context) => {
				onAction("close", context.pane.id);
				context.actions.close();
			},
		},
	];
}

export function rendererContext(
	overrides: {
		pinned?: boolean;
		parentDirection?: SplitDirection | null;
		actions?: Partial<RendererContext<StoryPaneData>["actions"]>;
	} = {},
): RendererContext<StoryPaneData> {
	const contextTab = tab("tab-dev", [PANES.dev]);
	return {
		pane: {
			...PANES.dev,
			pinned: overrides.pinned,
			parentDirection: overrides.parentDirection ?? null,
		},
		tab: { ...contextTab, position: 0 },
		isActive: true,
		store: createWorkspaceStore<StoryPaneData>({
			initialState: workspaceState([contextTab]),
		}),
		actions: {
			close: () => {},
			focus: () => {},
			setTitle: () => {},
			pin: () => {},
			updateData: () => {},
			split: () => {},
			...overrides.actions,
		},
		headerActions: null,
	};
}

export type StoryWorkspaceProps = Omit<
	WorkspaceProps<StoryPaneData>,
	"store" | "registry"
> & {
	initialState: WorkspaceState<StoryPaneData>;
	registry?: PaneRegistry<StoryPaneData>;
	/** Meta+W and Meta+Shift+W close through the store, as the desktop hotkeys do. */
	closeHotkeys?: boolean;
	onStore?: (store: StoreApi<WorkspaceStore<StoryPaneData>>) => void;
};

export function StoryWorkspace({
	initialState,
	registry = storyRegistry,
	closeHotkeys = false,
	onStore,
	...props
}: StoryWorkspaceProps) {
	const [store] = useState(() =>
		createWorkspaceStore<StoryPaneData>({ initialState }),
	);
	useEffect(() => onStore?.(store), [onStore, store]);
	useEffect(() => {
		if (!closeHotkeys) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (!event.metaKey || event.key.toLowerCase() !== "w") return;
			event.preventDefault();
			const state = store.getState();
			const tab = state.getActiveTab();
			if (!tab) return;
			if (event.shiftKey) state.removeTab(tab.id);
			else if (tab.activePaneId)
				state.closePane({ tabId: tab.id, paneId: tab.activePaneId });
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [closeHotkeys, store]);
	return (
		<DndProvider backend={inertDndBackend}>
			<Workspace store={store} registry={registry} {...props} />
		</DndProvider>
	);
}
