/** Fixes `Date.now()` and `new Date()` for a story; returns the cleanup. */
export function freezeTime(now: Date): () => void {
	const RealDate = Date;
	const fixed = now.getTime();
	class StoryDate extends RealDate {
		constructor(...args: ConstructorParameters<typeof Date> | []) {
			if (args.length === 0) super(fixed);
			else super(...(args as ConstructorParameters<typeof Date>));
		}
		static override now() {
			return fixed;
		}
	}
	globalThis.Date = StoryDate as DateConstructor;
	return () => {
		globalThis.Date = RealDate;
	};
}
