import { expect, test } from "bun:test";
import { createClock } from "./createClock";

function fakeDeps() {
	let time = 0;
	let timer: { run: () => void; ms: number } | null = null;
	let active = true;
	let appListener: ((active: boolean) => void) | null = null;
	return {
		deps: {
			now: () => time,
			setInterval: (run: () => void, ms: number) => {
				timer = { run, ms };
				return timer;
			},
			clearInterval: () => {
				timer = null;
			},
			isAppActive: () => active,
			onAppActiveChange: (listener: (active: boolean) => void) => {
				appListener = listener;
				return () => {
					appListener = null;
				};
			},
		},
		advance(ms: number) {
			time += ms;
			if (timer && ms >= timer.ms) timer.run();
		},
		setActive(next: boolean) {
			active = next;
			appListener?.(next);
		},
		running: () => timer !== null,
	};
}

test("moves on once a minute while subscribed and in the foreground, and stops otherwise", () => {
	const fake = fakeDeps();
	const clock = createClock(60_000, fake.deps);
	let renders = 0;

	fake.advance(5 * 60_000);
	const unsubscribe = clock.subscribe(() => renders++);
	expect(clock.getSnapshot()).toBe(5 * 60_000);
	expect(fake.running()).toBe(true);

	fake.advance(60_000);
	expect(clock.getSnapshot()).toBe(6 * 60_000);

	fake.setActive(false);
	expect(fake.running()).toBe(false);
	const rendersInBackground = renders;
	fake.advance(3 * 60_000);
	expect(renders).toBe(rendersInBackground);

	fake.setActive(true);
	expect(renders).toBe(rendersInBackground + 1);
	expect(clock.getSnapshot()).toBe(9 * 60_000);

	unsubscribe();
	expect(fake.running()).toBe(false);
});
