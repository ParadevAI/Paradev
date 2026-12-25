import { Trans } from "@lingui/react/macro";
import { workspaceTrpc } from "@superset/workspace-client";
import { useEffect, useState } from "react";
import { openVideo } from "./openVideo";

export function VideoPlayer({
	workspaceId,
	root,
	path,
}: {
	workspaceId: string;
	root: string;
	path: string;
}) {
	const client = workspaceTrpc.useUtils().client;
	const [url, setUrl] = useState<string>();
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		if (failed) return;
		const abort = new AbortController();
		let close: (() => void) | undefined;
		openVideo({ client, workspaceId, root, path, signal: abort.signal }).then(
			(video) => {
				if (abort.signal.aborted) {
					video.close();
					return;
				}
				close = video.close;
				setUrl(video.url);
			},
			() => {
				if (!abort.signal.aborted) setFailed(true);
			},
		);
		return () => {
			abort.abort();
			close?.();
		};
	}, [client, workspaceId, root, path, failed]);
	if (failed)
		return (
			<span role="alert" className="mt-2 block text-sm text-muted-foreground">
				<Trans>Failed to load file</Trans>
			</span>
		);
	if (!url)
		return (
			<output className="mt-2 block text-sm text-muted-foreground">
				<Trans>Loading</Trans>
			</output>
		);
	return (
		<video
			autoPlay
			controls
			playsInline
			src={url}
			aria-label={path}
			className="mt-2 block max-h-[60vh] w-full rounded-lg bg-black"
			onError={() => setFailed(true)}
		>
			<track kind="captions" />
		</video>
	);
}
