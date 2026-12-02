const running = new Set<string>();

export async function sendQueued<T>({
	key,
	next,
	send,
	sent,
}: {
	key: string;
	next: () => T | undefined;
	send: (item: T) => Promise<unknown>;
	sent: (item: T) => void;
}): Promise<void> {
	if (running.has(key)) return;
	running.add(key);
	try {
		let previous: T | undefined;
		for (
			let item = next();
			item !== undefined && item !== previous;
			item = next()
		) {
			await send(item);
			sent(item);
			previous = item;
		}
	} finally {
		running.delete(key);
	}
}
