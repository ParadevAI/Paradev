import type { LegendListProps } from "@legendapp/list/react-native";
import type { ReactElement, Ref } from "react";

export interface ConversationListHandle {
	scrollToEnd: (options: { animated: boolean }) => void;
	/** Moves only as far as it must to show the item between `top` and `bottom`, the covered edges. */
	reveal: (item: { index: number; top: number; bottom: number }) => void;
}

export type ConversationListProps<ItemT> = Omit<
	LegendListProps<ItemT>,
	"children" | "data" | "renderItem" | "onScroll" | "ref"
> & {
	data: readonly ItemT[];
	renderItem: LegendListProps<ItemT>["renderItem"];
	onScroll?: LegendListProps<ItemT>["onScroll"];
	/** Reports whether the list is pinned to its newest item. */
	onAtBottomChange: (atBottom: boolean) => void;
	/** An older page is on its way, so the rows on screen stay where they are when it arrives. */
	loadingOlder?: boolean;
	/** Development builds: the list's first size, own scrolls, ready and native scroll, for `[chat-timing]`. */
	onTiming?: (event: string) => void;
	ref?: Ref<ConversationListHandle>;
};

/** The scrolling list of a conversation, newest item last. */
export type ConversationListComponent = <ItemT>(
	props: ConversationListProps<ItemT>,
) => ReactElement;
