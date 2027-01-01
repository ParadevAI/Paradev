import { ItemBodiesProvider } from "@superset/chat/react";
import type { ReactNode } from "react";
import { useChatActivityStore } from "../../../stores/chatActivityStore";

const ignore = () => {};

/** The sheet is its own route, outside the transcript's provider. */
export function ActivityItemBodies({ children }: { children: ReactNode }) {
	const request = useChatActivityStore((state) => state.bodies?.request);
	return (
		<ItemBodiesProvider requestItemBodies={request ?? ignore}>
			{children}
		</ItemBodiesProvider>
	);
}
