/** Where the rows on screen came from, for the timing log. */
export function rowsSource(state: {
	placeholder: boolean;
	hostItems: number;
	status: "loading" | "ready";
}): "launch" | "stored" | "cached" | "live" {
	if (state.placeholder) return "launch";
	if (state.hostItems === 0) return "stored";
	return state.status === "ready" ? "live" : "cached";
}
