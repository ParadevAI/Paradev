import type { Dev } from "@superset/chats-core";
import { DevFace } from "renderer/routes/_authenticated/_dashboard/chats/components/DevFace";

/** Whose section of the side panel follows, when the chat has two or more Devs. */
export function DevHeading({ dev }: { dev: Dev }) {
	return (
		<h3 className="flex min-w-0 items-center gap-2 px-1 font-medium text-sm">
			<DevFace devId={dev.id} size={20} className="shrink-0" />
			<span className="truncate">{dev.name}</span>
		</h3>
	);
}
