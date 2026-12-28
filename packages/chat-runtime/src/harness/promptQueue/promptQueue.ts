export class PromptQueue<T> {
	private readonly pending: { value?: T }[] = [];

	constructor(private readonly ready: () => void) {}

	get resolving(): boolean {
		return this.pending.some((entry) => entry.value === undefined);
	}

	push(build: () => T | Promise<T>): void {
		const entry: { value?: T } = {};
		this.pending.push(entry);
		const resolve = (value: T) => {
			entry.value = value;
			if (this.pending[0] === entry) this.ready();
		};
		const input = build();
		if (input instanceof Promise) void input.then(resolve);
		else resolve(input);
	}

	take(): T | undefined {
		if (this.pending[0]?.value === undefined) return;
		return this.pending.shift()?.value;
	}

	drop(): boolean {
		if (!this.pending.shift()) return false;
		if (this.pending[0]?.value !== undefined) this.ready();
		return true;
	}
}
