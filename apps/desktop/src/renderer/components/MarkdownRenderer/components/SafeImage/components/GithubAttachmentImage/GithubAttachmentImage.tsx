import { type ReactNode, useState } from "react";
import { useGithubAttachmentRepository } from "renderer/components/MarkdownRenderer/providers/GithubAttachmentProvider";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { ConnectionAttachmentImage } from "./components/ConnectionAttachmentImage";
import { SIGNED_URL_FRESH_MS } from "./constants";

interface GithubAttachmentImageProps {
	url: string;
	renderImage: (src: string, onError: () => void) => ReactNode;
	fallback: ReactNode;
}

/** A private repository's attachment, loaded through the GitHub login on this machine, or the person's Paradev connection without one. */
export function GithubAttachmentImage({
	url,
	renderImage,
	fallback,
}: GithubAttachmentImageProps) {
	const repository = useGithubAttachmentRepository();
	const signed = electronTrpc.viewerGithub.getAttachmentUrl.useQuery(
		{ url, repoFullName: repository?.repoFullName },
		{
			staleTime: (query) => (query.state.data?.url ? SIGNED_URL_FRESH_MS : 0),
			gcTime: SIGNED_URL_FRESH_MS,
			retry: false,
			refetchOnWindowFocus: false,
		},
	);
	const [failedUrl, setFailedUrl] = useState<string | null>(null);
	if (signed.isPending) return null;
	const signedUrl = signed.data?.url;
	if (signedUrl && signedUrl !== failedUrl) {
		return renderImage(signedUrl, () => setFailedUrl(signedUrl));
	}
	if (repository?.organizationId) {
		return (
			<ConnectionAttachmentImage
				url={url}
				organizationId={repository.organizationId}
				repoFullName={repository.repoFullName}
				renderImage={renderImage}
				fallback={fallback}
			/>
		);
	}
	return fallback;
}
