/** Same rule as `gh pr create --fill`: one commit needs no list, the title says it. */
export function describeCommits(commits: { message: string }[]): string {
	if (commits.length < 2) return "";
	return commits
		.map((commit) => `- ${commit.message}`)
		.reverse()
		.join("\n");
}
