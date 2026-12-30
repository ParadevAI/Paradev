import { appLinkFromUrl } from "@/lib/app-links";
import { fileReferenceFromUrl } from "@/lib/file-links";
import { pullRequestFromUrl } from "@/lib/pull-request-links";

export interface LinkRepo {
	owner: string;
	name: string;
}

export type LinkDestination =
	| { to: "page"; slug: string }
	| { to: "workspace"; workspaceId: string; sessionId?: string }
	| { to: "file"; workspaceId: string; path: string; line?: number }
	| {
			to: "pull-request";
			workspaceId: string;
			owner: string;
			repo: string;
			pullNumber: number;
	  }
	| { to: "browser"; url: string };

function sameName(a: string, b: string): boolean {
	return a.toLowerCase() === b.toLowerCase();
}

/** Where a tapped link goes: a screen of this app when it has one, else the browser. */
export function linkDestination(
	url: string,
	{
		webUrl,
		workspaceId,
		repo,
	}: { webUrl: string; workspaceId?: string; repo?: LinkRepo | null },
): LinkDestination {
	const app = appLinkFromUrl(url, webUrl);
	if (app?.kind === "page") return { to: "page", slug: app.slug };
	if (app?.kind === "workspace") {
		const { workspaceId, sessionId } = app;
		return { to: "workspace", workspaceId, sessionId };
	}
	if (app) return { to: "browser", url: app.webUrl };
	if (!workspaceId) return { to: "browser", url };

	const pullRequest = pullRequestFromUrl(url);
	if (
		pullRequest &&
		(repo === undefined ||
			(repo !== null &&
				sameName(pullRequest.owner, repo.owner) &&
				sameName(pullRequest.repo, repo.name)))
	) {
		return { to: "pull-request", workspaceId, ...pullRequest };
	}
	const file = fileReferenceFromUrl(url);
	return file ? { to: "file", workspaceId, ...file } : { to: "browser", url };
}
