/** The hook a job's watcher waits on. Kept free of imports: the job watch workflow's own code calls it. */
export const jobToken = (agentId: string, jobId: string) =>
	`chats-job:${agentId}:${jobId}`;
