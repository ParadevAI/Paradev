import { isNewThread } from "@superset/chats-sync";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { chatDraft } from "../../utils/chatDrafts";

const MAX_TABS_PER_CHAT = 20;
const MAX_CHATS = 50;
const TASK_PREFIX = "task:";
const NO_TABS: string[] = [];

/** A task's tab goes by the task, which may have no thread yet. */
export const taskTab = (taskId: string) => `${TASK_PREFIX}${taskId}`;
export const taskIdOfTab = (tab: string) =>
	tab.startsWith(TASK_PREFIX) ? tab.slice(TASK_PREFIX.length) : null;

export const chatTabsKey = (personId: string, chatId: string) =>
	`${personId}:${chatId}`;

interface ThreadTabsState {
	/** Each chat's open tabs, by `chatTabsKey`; the chat whose tabs changed last is last. */
	open: Record<string, string[]>;
	/** The tab in front in each chat; none is the main conversation. */
	active: Record<string, string>;
	/** The new threads whose tabs were closed in each chat, until the app closes: `+` brings back one with unsent words. */
	closedNew: Record<string, string[]>;
	openTab: (key: string, tab: string) => void;
	closeTab: (key: string, tab: string) => void;
	/** Closes the tab of a thread that is gone. In front, it leads to the main conversation and not to its neighbour. */
	dropTab: (key: string, tab: string) => void;
	/** Shows an open tab, or the main conversation. */
	showTab: (key: string, tab: string | null) => void;
	/** A tab turned out to stand for something else: the thread that the server made of a new one, or a thread's task. */
	replaceTab: (tab: string, by: string) => void;
}

/** With one tab too many, the oldest without a draft goes; the last is the one just opened. */
function withinLimit(tabs: string[]): string[] {
	if (tabs.length <= MAX_TABS_PER_CHAT) return tabs;
	const gone = tabs.slice(0, -1).find((tab) => !chatDraft(tab)) ?? tabs[0];
	return tabs.filter((tab) => tab !== gone);
}

function withTabs(
	open: Record<string, string[]>,
	key: string,
	tabs: string[],
): Record<string, string[]> {
	const { [key]: _tabs, ...others } = open;
	if (tabs.length === 0) return others;
	return Object.fromEntries(
		[...Object.entries(others), [key, withinLimit(tabs)] as const].slice(
			-MAX_CHATS,
		),
	);
}

function without(
	active: Record<string, string>,
	key: string,
): Record<string, string> {
	const { [key]: _tab, ...others } = active;
	return others;
}

export const useThreadTabsStore = create<ThreadTabsState>()(
	persist(
		(set) => ({
			open: {},
			active: {},
			closedNew: {},
			openTab: (key, tab) =>
				set(({ open, active }) => ({
					open: open[key]?.includes(tab)
						? open
						: withTabs(open, key, [...(open[key] ?? []), tab]),
					active: { ...active, [key]: tab },
				})),
			closeTab: (key, tab) =>
				set(({ open, active, closedNew }) => {
					const tabs = open[key] ?? NO_TABS;
					const index = tabs.indexOf(tab);
					if (index === -1) return {};
					const left = tabs.filter((entry) => entry !== tab);
					const next = left[index] ?? left[index - 1];
					const closed = (closedNew[key] ?? NO_TABS).filter(
						(entry) => entry !== tab,
					);
					return {
						open: withTabs(open, key, left),
						...(isNewThread(tab)
							? { closedNew: { ...closedNew, [key]: [...closed, tab] } }
							: {}),
						active:
							active[key] !== tab
								? active
								: next
									? { ...active, [key]: next }
									: without(active, key),
					};
				}),
			dropTab: (key, tab) =>
				set(({ open, active }) => ({
					open: withTabs(
						open,
						key,
						(open[key] ?? NO_TABS).filter((entry) => entry !== tab),
					),
					active: active[key] === tab ? without(active, key) : active,
				})),
			showTab: (key, tab) =>
				set(({ active }) => ({
					active: tab ? { ...active, [key]: tab } : without(active, key),
				})),
			replaceTab: (tab, by) =>
				set(({ open, active }) => {
					const renamed = (entry: string) => (entry === tab ? by : entry);
					return {
						open: Object.fromEntries(
							Object.entries(open).map(([key, tabs]) => [
								key,
								tabs.includes(tab) ? [...new Set(tabs.map(renamed))] : tabs,
							]),
						),
						active: Object.fromEntries(
							Object.entries(active).map(([key, entry]) => [
								key,
								renamed(entry),
							]),
						),
					};
				}),
		}),
		{
			name: "chat-thread-tabs",
			version: 1,
			partialize: ({ open }) => ({
				open: Object.fromEntries(
					Object.entries(open)
						.map(
							([key, tabs]) =>
								[key, tabs.filter((tab) => !isNewThread(tab))] as const,
						)
						.filter(([, tabs]) => tabs.length > 0),
				),
			}),
		},
	),
);

/** A chat's open tabs and the one in front; null is the main conversation. */
export function useThreadTabs(key: string) {
	const tabs = useThreadTabsStore((store) => store.open[key] ?? NO_TABS);
	const active = useThreadTabsStore((store) => store.active[key]);
	return { tabs, active: active && tabs.includes(active) ? active : null };
}
