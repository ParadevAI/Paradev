import { type ReactNode, useState } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { SIGNED_URL_FRESH_MS } from "../../constants";

interface ConnectionAttachmentImageProps {
	url: string;
	organizationId: string;
	repoFullName: string;
	renderImage: (src: string, onError: () => void) => ReactNode;
	fallback: ReactNode;
}

/** A private repository's attachment, signed by the API with the person's Paradev GitHub connection. */
export function ConnectionAttachmentImage({
	url,
	organizationId,
	repoFullName,
	renderImage,
	fallback,
}: ConnectionAttachmentImageProps) {
	const signed = cloudTrpc.integration.github.getAttachmentUrl.useQuery(
		{ url, organizationId, repoFullName },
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
	if (!signedUrl || signedUrl === failedUrl) return fallback;
	return renderImage(signedUrl, () => setFailedUrl(signedUrl));
}
