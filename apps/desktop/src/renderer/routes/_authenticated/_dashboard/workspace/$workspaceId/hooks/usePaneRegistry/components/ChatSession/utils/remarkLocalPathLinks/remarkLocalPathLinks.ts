import { sandboxWorkspaceSource } from "../workspaceSource";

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
	if ((node.type === "link" || node.type === "image") && node.url) {
		const source = sandboxWorkspaceSource(node.url);
		if (source && (/^file:\/\//i.test(source) || !URL_SCHEME.test(source))) {
			if (node.type === "image") {
				node.data = {
					hName: WORKSPACE_IMAGE_TAG,
					hProperties: { source },
				};
			} else if (!source.startsWith("#")) {
				node.url = LOCAL_PATH_PREFIX + encodeURIComponent(source);
			}
		}
	}
	for (const child of node.children ?? []) rewriteLocalPaths(child);
}

export function remarkLocalPathLinks() {
	return (tree: MarkdownNode) => rewriteLocalPaths(tree);
}
