import { useLingui } from "@lingui/react/macro";
import type { FileSends } from "@superset/chats-sync";
import {
	MAX_ATTACHMENT_BYTES,
	MAX_ATTACHMENTS,
} from "@superset/shared/attachment-limits";
import { toast } from "@superset/ui/sonner";
import { useCallback } from "react";

const MAX_ATTACHMENT_MB = MAX_ATTACHMENT_BYTES / (1024 * 1024);

/** Sends each file as its own message; the text is the first one's caption. */
export function useFileSender(chatId: string, files: FileSends | undefined) {
	const { t } = useLingui();
	return useCallback(
		(text: string, dropped: File[]) => {
			const fitting = dropped.filter(
				(file) => file.size <= MAX_ATTACHMENT_BYTES,
			);
			for (const { name, size } of dropped) {
				if (size <= MAX_ATTACHMENT_BYTES) continue;
				toast.error(
					t({ message: `${name} is over the ${MAX_ATTACHMENT_MB} MB limit` }),
				);
			}
			if (fitting.length > MAX_ATTACHMENTS) {
				toast.error(
					t({ message: `Only the first ${MAX_ATTACHMENTS} files were sent` }),
				);
			}
			fitting.slice(0, MAX_ATTACHMENTS).forEach((file, index) => {
				const localUri = file.type.startsWith("image/")
					? URL.createObjectURL(file)
					: undefined;
				files?.send({
					chatId,
					name: file.name,
					size: file.size,
					caption: (index === 0 && text) || undefined,
					localUri,
					read: async () => ({
						sha256: "",
						readPart: async (_part, start, end) =>
							new Uint8Array(await file.slice(start, end).arrayBuffer()),
					}),
					onDone: () => {
						if (localUri) URL.revokeObjectURL(localUri);
					},
				});
			});
		},
		[chatId, files, t],
	);
}
