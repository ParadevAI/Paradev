import { createContext, type ReactNode, useContext, useMemo } from "react";

export interface GithubAttachmentRepository {
	repoFullName: string;
	/** Whose Paradev GitHub connection to ask when this machine has no login. */
	organizationId: string | null;
}

const GithubAttachmentContext =
	createContext<GithubAttachmentRepository | null>(null);

/** Names the repository the markdown below was posted in, which GitHub needs to sign its private images. */
export function GithubAttachmentProvider({
	repoFullName,
	organizationId,
	children,
}: {
	repoFullName: string | null;
	organizationId: string | null;
	children: ReactNode;
}) {
	const value = useMemo(
		() => (repoFullName ? { repoFullName, organizationId } : null),
		[repoFullName, organizationId],
	);
	return (
		<GithubAttachmentContext.Provider value={value}>
			{children}
		</GithubAttachmentContext.Provider>
	);
}

export function useGithubAttachmentRepository(): GithubAttachmentRepository | null {
	return useContext(GithubAttachmentContext);
}
