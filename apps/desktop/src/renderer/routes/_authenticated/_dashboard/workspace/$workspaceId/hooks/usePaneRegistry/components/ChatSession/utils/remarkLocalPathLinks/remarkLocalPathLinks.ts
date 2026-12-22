export const LOCAL_PATH_PREFIX = "/__superset_local_path__/";

export const WORKSPACE_IMAGE_TAG = "workspace-image";

const URL_SCHEME = /^[a-z][a-z0-9+.-]*:(?!\d+(?::\d+)?$)/i;

interface MarkdownNode {
	type: string;
	url?: string;
	data?: { hName: string; hProperties: { source: string } };
	children?: MarkdownNode[];
}

function rewriteLocalPaths(node: MarkdownNode) {
	if (
		node.type === "image" &&
		node.url !== undefined &&
		!URL_SCHEME.test(node.url)
	) {
		node.data = {
			hName: WORKSPACE_IMAGE_TAG,
			hProperties: { source: node.url },
		};
		return;
	}
	if (
		node.type === "link" &&
		node.url &&
		!node.url.startsWith("#") &&
		(node.url.startsWith("file://") || !URL_SCHEME.test(node.url))
	) {
		node.url = LOCAL_PATH_PREFIX + encodeURIComponent(node.url);
	}
	for (const child of node.children ?? []) rewriteLocalPaths(child);
}

export function remarkLocalPathLinks() {
	return (tree: MarkdownNode) => rewriteLocalPaths(tree);
}
