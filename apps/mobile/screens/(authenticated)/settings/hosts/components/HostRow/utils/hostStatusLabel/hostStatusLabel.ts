import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { HostPresenceStatus } from "@/hooks/useHostsPresence";
import {
	type PlaceStatus,
	placeStatus,
} from "@/screens/(authenticated)/(home)/utils/placeStatus";

const LABELS: Record<PlaceStatus, MessageDescriptor> = {
	online: msg({ message: "Online" }),
	offline: msg({ message: "Offline" }),
	pending: msg({ message: "Checking…" }),
	unknown: msg({ message: "Can’t check" }),
};

export function hostStatusLabel(
	isOnline: boolean,
	presenceStatus: HostPresenceStatus,
): MessageDescriptor {
	return LABELS[placeStatus(isOnline, presenceStatus)];
}
