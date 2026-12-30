import { describe, expect, test } from "bun:test";
import {
	canTickHost,
	defaultSelection,
	isAllHostsOffered,
	isEverything,
	resolveSelection,
	selectedHosts,
	selectionLabel,
	selectionScope,
	toggleCloud,
	toggleHost,
} from "./scopeSelection";

const host = (machineId: string, isOnline = true) => ({
	machineId,
	name: machineId.toUpperCase(),
	isOnline,
});
const four = [host("a", false), host("b"), host("c"), host("d")];

describe("defaultSelection", () => {
	test("ticks everything for three hosts or fewer", () => {
		expect(defaultSelection([host("b"), host("a")], true)).toEqual({
			hosts: ["a", "b"],
			cloud: true,
		});
	});

	test("ticks the first online host when there are more", () => {
		expect(defaultSelection(four, true)).toEqual({
			hosts: ["b"],
			cloud: false,
		});
	});

	test("lands on Cloud only once an empty roster has answered", () => {
		expect(defaultSelection([], true)).toEqual({
			hosts: [],
			cloud: true,
		});
		expect(defaultSelection([], false)).toEqual({
			hosts: [],
			cloud: false,
		});
	});
});

describe("resolveSelection", () => {
	const base = { hosts: four, hostsAnswered: true };

	test("drops a ticked host that no longer exists", () => {
		expect(
			resolveSelection({
				...base,
				saved: { hosts: ["gone", "c"], cloud: false },
			}),
		).toEqual({ hosts: ["c"], cloud: false });
	});

	test("falls back to the default when nothing valid remains", () => {
		expect(
			resolveSelection({ ...base, saved: { hosts: ["gone"], cloud: false } }),
		).toEqual({ hosts: ["b"], cloud: false });
	});
});

describe("the cap", () => {
	const three = { hosts: ["a", "b", "c"], cloud: false };

	test("a fourth host can't be ticked; Cloud does not count", () => {
		expect(canTickHost(three, "d")).toBe(false);
		expect(toggleHost(three, "d")).toBe(three);
		expect(toggleCloud(three)).toEqual({ ...three, cloud: true });
	});

	test("the last ticked place stays ticked", () => {
		const one = { hosts: ["a"], cloud: false };
		expect(toggleHost(one, "a")).toBe(one);
		const cloudOnly = { hosts: [], cloud: true };
		expect(toggleCloud(cloudOnly)).toBe(cloudOnly);
	});
});

describe("selectionLabel", () => {
	test("names one place, says All hosts for everything, else counts places", () => {
		const hosts = [host("a"), host("b")];
		expect(selectionLabel({ hosts: ["a"], cloud: false }, hosts)).toEqual({
			kind: "host",
			machineId: "a",
		});
		expect(selectionLabel({ hosts: [], cloud: true }, hosts)).toEqual({
			kind: "cloud",
		});
		expect(selectionLabel({ hosts: ["a", "b"], cloud: true }, hosts)).toEqual({
			kind: "all",
		});
		expect(selectionLabel({ hosts: ["a"], cloud: true }, hosts)).toEqual({
			kind: "count",
			count: 2,
		});
	});
});

describe("selectionScope", () => {
	test("one place renders as that place, more as labelled places", () => {
		expect(selectionScope({ hosts: ["a"], cloud: false })).toBe("host");
		expect(selectionScope({ hosts: [], cloud: true })).toBe("cloud");
		expect(selectionScope({ hosts: ["a"], cloud: true })).toBe("multi");
	});

	test("lists only the ticked hosts, by name", () => {
		expect(
			selectedHosts(four, { hosts: ["d", "b"], cloud: false }).map(
				(h) => h.machineId,
			),
		).toEqual(["b", "d"]);
	});
});

describe("resolveSelection before the roster answers", () => {
	test("keeps the saved pick, unchecked, rather than falling back", () => {
		expect(
			resolveSelection({
				saved: { hosts: ["gone"], cloud: true },
				hosts: [],
				hostsAnswered: false,
			}),
		).toEqual({ hosts: ["gone"], cloud: true });
	});

	test("slices a saved pick of more than three hosts to the cap", () => {
		const saved = { hosts: ["a", "b", "c", "d"], cloud: false };
		expect(
			resolveSelection({
				saved,
				hosts: [],
				hostsAnswered: false,
			}).hosts,
		).toEqual(["a", "b", "c"]);
		expect(
			resolveSelection({
				saved,
				hosts: four,
				hostsAnswered: true,
			}).hosts,
		).toEqual(["a", "b", "c"]);
	});
});

describe("isAllHostsOffered", () => {
	test("offers All hosts for two to three places' worth of choice", () => {
		expect(isAllHostsOffered(0)).toBe(false);
		expect(isAllHostsOffered(1)).toBe(true);
		expect(isAllHostsOffered(3)).toBe(true);
		expect(isAllHostsOffered(4)).toBe(false);
	});
});

describe("isEverything", () => {
	test("needs every host and Cloud ticked", () => {
		const hosts = [host("a"), host("b")];
		expect(isEverything({ hosts: ["a", "b"], cloud: true }, hosts)).toBe(true);
		expect(isEverything({ hosts: ["a", "b"], cloud: false }, hosts)).toBe(
			false,
		);
		expect(isEverything({ hosts: ["a"], cloud: true }, hosts)).toBe(false);
	});
});
