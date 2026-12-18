import { workspaceTrpc } from "@superset/workspace-client";
import { useCallback } from "react";
import type { HostAttachmentRead } from "../../../useAttachmentSource";

export function useHostAttachmentRead(): HostAttachmentRead {
	const host = workspaceTrpc.useUtils().client;
	return useCallback(
		(attachmentId) => host.attachments.read.query({ attachmentId }),
		[host],
	);
}
