/** The hook a job's watcher waits on. */
export const jobToken = (agentId: string, jobId: string) =>
	`chats-job:${agentId}:${jobId}`;
