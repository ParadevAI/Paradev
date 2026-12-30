const CAPACITY = 500;

/** A retried command gets the first run's result; a failed run is not kept, so its retry runs. */
export class CommandResults {
	private readonly results = new Map<string, Promise<unknown>>();

	run<T>(key: string, execute: () => Promise<T>): Promise<T> {
		const earlier = this.results.get(key);
		if (earlier) return earlier as Promise<T>;
		const result = execute();
		this.results.set(key, result);
		result.catch(() => this.results.delete(key));
		const oldest = this.results.keys().next();
		if (this.results.size > CAPACITY && !oldest.done)
			this.results.delete(oldest.value);
		return result;
	}
}
