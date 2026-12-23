import type { LinearIssue } from "@superset/tools/operations/tasks/tracker";

export function linearIssueRow(issue: LinearIssue) {
	return {
		id: issue.id,
		slug: issue.identifier,
		title: issue.title,
		status: issue.state.name,
		priority: issue.priority,
		dueDate: issue.dueDate ?? null,
		createdAt: issue.createdAt,
		updatedAt: issue.updatedAt,
		assignee: issue.assignee?.displayName ?? "—",
		project: issue.project?.name ?? "—",
		team: issue.team.key,
		url: issue.url,
		branch: issue.branchName,
	};
}
