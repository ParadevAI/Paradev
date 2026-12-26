import { ipcRenderer } from "electron";
import {
	type ReadVideoChunk,
	WORKSPACE_VIDEO_CHANNEL,
} from "shared/workspace-video";

export function openWorkspaceVideo(
	path: string,
	size: number,
	read: ReadVideoChunk,
	cancel: (id: number) => void,
	onError: () => void,
) {
	const { port1, port2 } = new MessageChannel();
	return new Promise<{ url: string; close: () => void }>((resolve, reject) => {
		port1.onmessage = ({ data: url }) => {
			if (typeof url !== "string") {
				port1.close();
				reject(new Error("Invalid video source"));
				return;
			}
			port1.onmessage = async ({
				data: { id, offset, length, cancel: cancelled, failed },
			}) => {
				if (failed) return onError();
				if (cancelled) return cancel(id);
				const content = await read(offset, length, id).catch(() => null);
				port1.postMessage({ id, content });
			};
			resolve({ url, close: () => port1.close() });
		};
		ipcRenderer.postMessage(WORKSPACE_VIDEO_CHANNEL, { path, size }, [port2]);
	});
}
