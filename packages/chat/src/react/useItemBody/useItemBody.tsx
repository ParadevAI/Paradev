import { createContext, type ReactNode, useContext, useEffect } from "react";
import { hasOmittedBody } from "../../core";
import type { Item } from "../../protocol/items";

export type RequestItemBodies = (itemIds: readonly string[]) => void;

const ItemBodiesContext = createContext<RequestItemBodies | null>(null);

export function ItemBodiesProvider({
	children,
	requestItemBodies,
}: {
	children: ReactNode;
	requestItemBodies: RequestItemBodies;
}) {
	return (
		<ItemBodiesContext.Provider value={requestItemBodies}>
			{children}
		</ItemBodiesContext.Provider>
	);
}

export function useItemBody(item: Item | undefined): void {
	const requestItemBodies = useContext(ItemBodiesContext);
	const omittedId = item && hasOmittedBody(item) ? item.id : undefined;
	useEffect(() => {
		if (omittedId !== undefined) requestItemBodies?.([omittedId]);
	}, [omittedId, requestItemBodies]);
}
