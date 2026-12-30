import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { PlaceStatus } from "@/screens/(authenticated)/(home)/utils/placeStatus";

export function hostNotice(
	hostName: string,
	status: PlaceStatus,
): MessageDescriptor | null {
	if (status === "offline") return msg({ message: `${hostName} is offline` });
	if (status === "unknown") return msg({ message: `Can’t check ${hostName}` });
	return null;
}
