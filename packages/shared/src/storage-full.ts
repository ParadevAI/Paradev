const STORAGE_FULL_CODES = new Set(["ENOSPC", "SQLITE_FULL"]);

export function isStorageFull(error: unknown): boolean {
	if (!error || typeof error !== "object") return false;
	const { code, syscall } = error as { code?: unknown; syscall?: unknown };
	// Linux reports the inotify watch limit as ENOSPC on the "watch" syscall.
	if (syscall === "watch") return false;
	return typeof code === "string" && STORAGE_FULL_CODES.has(code);
}
