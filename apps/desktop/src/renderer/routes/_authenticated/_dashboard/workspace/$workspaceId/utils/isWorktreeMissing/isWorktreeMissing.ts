export function isWorktreeMissing(
	query: {
		isFetching: boolean;
		isFetchedAfterMount: boolean;
		data?: { worktreeExists: boolean };
	},
	starting: boolean,
): boolean {
	return (
		!starting &&
		query.isFetchedAfterMount &&
		query.data?.worktreeExists === false
	);
}
