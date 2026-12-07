import { GitHubAuthorAvatar } from "renderer/routes/_authenticated/_dashboard/tasks/components/GitHubAuthorAvatar";

interface GitHubIssueAuthorProps {
	login: string;
}

export function GitHubIssueAuthor({ login }: GitHubIssueAuthorProps) {
	return (
		<span
			className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground"
			title={login}
		>
			<GitHubAuthorAvatar login={login} />
			<span className="sr-only @md:not-sr-only">{login}</span>
		</span>
	);
}
