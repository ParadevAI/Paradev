export function isWorktreeMissing(
	query: {
		isFetching: boolean;
		isFetchedAfterMount: boolean;
		data?: { worktreeExists: boolean };
	},
	provisioning: boolean,
): boolean {
	return (
		!provisioning &&
		query.isFetchedAfterMount &&
		query.data?.worktreeExists === false
	);
}
