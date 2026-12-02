export async function sendQueued<T>({
	next,
	send,
	sent,
}: {
	next: () => T | undefined;
	send: (item: T) => Promise<unknown>;
	sent: (item: T) => void;
}): Promise<void> {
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
}
