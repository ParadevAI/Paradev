import { ItemBodiesProvider } from "@superset/chat/react";
import type { ReactNode } from "react";
import {
	type ActivityBodies,
	useActivityBodies,
} from "../../stores/chatActivityStore";

const ignore = () => {};

/** Gives one reader of tool bodies to the rows inside and to the activity sheet. */
export function ChatBodiesProvider({
	bodies,
	children,
}: {
	bodies: ActivityBodies | undefined;
	children: ReactNode;
}) {
	useActivityBodies(bodies);
	return (
		<ItemBodiesProvider requestItemBodies={bodies?.request ?? ignore}>
			{children}
		</ItemBodiesProvider>
	);
}
