export function isWorktreeMissing(
	query: {
		isFetching: boolean;
		isFetchedAfterMount: boolean;
		data?: { worktreeExists: boolean };
	},
	isCloud: boolean,
): boolean {
	return (
		!isCloud &&
		query.isFetchedAfterMount &&
		query.data?.worktreeExists === false
	);
}
