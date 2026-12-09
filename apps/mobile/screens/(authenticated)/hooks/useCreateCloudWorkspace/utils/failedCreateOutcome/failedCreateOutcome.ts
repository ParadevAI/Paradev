export function failedCreateOutcome(failure: {
	transport: boolean;
	reused: boolean;
	listed: boolean;
}): "created" | "retrySameIds" | "retryNewIds" {
	if (failure.listed) return "created";
	return failure.transport || failure.reused ? "retrySameIds" : "retryNewIds";
}
