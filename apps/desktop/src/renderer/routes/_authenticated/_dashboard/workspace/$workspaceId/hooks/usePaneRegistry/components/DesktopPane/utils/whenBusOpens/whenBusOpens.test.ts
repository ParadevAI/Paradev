import { expect, test } from "bun:test";
import { whenBusOpens } from "./whenBusOpens";

type State = "connecting" | "open" | "closed";

function fakeBus(initial: State) {
	let listener: ((status: { state: State }) => void) | null = null;
	let held = 0;
	return {
		emit: (state: State) => listener?.({ state }),
		held: () => held,
		bus: {
			getConnectionStatus: () => ({ state: initial }),
			subscribeConnectionStatus: (next: (status: { state: State }) => void) => {
				listener = next;
				return () => {
					listener = null;
				};
			},
			retain: () => {
				held++;
				return () => {
					held--;
				};
			},
		},
	};
}

test("fires each time the bus opens after being down, not while it stays open, and lets go on cleanup", () => {
	const { bus, emit, held } = fakeBus("closed");
	let opens = 0;
	const stop = whenBusOpens(bus as never, () => opens++);
	emit("connecting");
	emit("open");
	emit("open");
	emit("closed");
	emit("open");
	expect(opens).toBe(2);
	expect(held()).toBe(1);
	stop();
	expect(held()).toBe(0);
	emit("connecting");
	emit("open");
	expect(opens).toBe(2);
});
