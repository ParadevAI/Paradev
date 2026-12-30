export function storedSnapshotKey(storedId: string | null) {
	return ["cloud", "chatHistory", "snapshot", storedId] as const;
}
