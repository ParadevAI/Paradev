/**
 * The bearer each host URL takes, by URL. A URL held for a ticket is a gate
 * URL, and a gate refuses the user's JWT: it gets its ticket or no bearer,
 * never the JWT.
 */
export interface HostTickets {
	set(url: string, token: string): void;
	remove(url: string): void;
	/** Requests to the URL wait until `until` settles or its ticket is set. */
	hold(url: string, until: Promise<unknown>): void;
	holdUnlessKnown(url: string, until: () => Promise<unknown>): void;
	hasOrAwaits(url: string): boolean;
	/** Rejects when the hold's `until` rejects. */
	held(url: string): Promise<void> | undefined;
	get(url: string): string | null;
	usesJwt(url: string): boolean;
}

export function createHostTickets(): HostTickets {
	const tickets = new Map<string, string>();
	const pending = new Map<
		string,
		{ promise: Promise<void>; resolve: () => void }
	>();
	const ticketOnly = new Set<string>();

	function hasOrAwaits(url: string): boolean {
		return tickets.has(url) || pending.has(url);
	}

	function hold(url: string, until: Promise<unknown>): void {
		let resolve = () => {};
		const promise = new Promise<void>((settle, reject) => {
			resolve = settle;
			until.then(() => settle(), reject);
		});
		promise.catch(() => {});
		ticketOnly.add(url);
		pending.set(url, { promise, resolve });
		until.then(
			() => pending.delete(url),
			() => pending.delete(url),
		);
	}

	return {
		set(url, token) {
			tickets.set(url, token);
			pending.get(url)?.resolve();
		},
		remove: (url) => void tickets.delete(url),
		hold,
		holdUnlessKnown(url, until) {
			if (!hasOrAwaits(url)) hold(url, until());
		},
		hasOrAwaits,
		held: (url) => pending.get(url)?.promise,
		get: (url) => tickets.get(url) ?? null,
		usesJwt: (url) => !tickets.has(url) && !ticketOnly.has(url),
	};
}
