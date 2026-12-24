import { DeepLinkRedirect } from "@/components/DeepLinkRedirect";

interface PageProps {
	params: Promise<{ groupId: string; threadId: string }>;
}

/** Desktop builds from before threads open the chat and ignore `thread`; a path of its own would be "not found" there. */
export default async function ThreadDeepLinkPage({ params }: PageProps) {
	const { groupId, threadId } = await params;
	const search = new URLSearchParams({ thread: threadId });
	return (
		<DeepLinkRedirect path={`chats/${encodeURIComponent(groupId)}?${search}`} />
	);
}
