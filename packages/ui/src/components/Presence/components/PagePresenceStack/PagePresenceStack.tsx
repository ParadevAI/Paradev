"use client";

import { useNow } from "../../../../hooks/use-now";
import {
	usePresenceViewers,
	usePresenceVisitors,
} from "../../stores/presenceStore";
import { PagePresenceStackView } from "./components/PagePresenceStackView";

const NOW_TICK_MS = 30_000;

interface PagePresenceStackProps {
	pageId: string | undefined;
	viewerId: string | undefined;
	onOpenPerson?: (userId: string) => void;
}

export function PagePresenceStack({
	pageId,
	viewerId,
	onOpenPerson,
}: PagePresenceStackProps) {
	const now = useNow(NOW_TICK_MS);
	const visitors = usePresenceVisitors(pageId);
	const viewers = usePresenceViewers(pageId);
	return (
		<PagePresenceStackView
			visitors={visitors}
			viewers={viewers}
			viewerId={viewerId}
			now={now}
			onOpenPerson={onOpenPerson}
		/>
	);
}
