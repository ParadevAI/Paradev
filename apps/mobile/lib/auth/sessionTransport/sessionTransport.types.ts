export type SessionHeaders = () => Promise<Record<string, string>>;

export type SessionFetch = typeof fetch;
