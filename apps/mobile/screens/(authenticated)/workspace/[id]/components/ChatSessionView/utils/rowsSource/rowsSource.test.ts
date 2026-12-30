import { expect, test } from "bun:test";
import { rowsSource } from "./rowsSource";

test("rows are the stored copy until the box's transcript is there", () => {
	const waiting = { placeholder: false, status: "loading" } as const;
	expect(rowsSource({ ...waiting, hostItems: 0 })).toBe("stored");
	expect(rowsSource({ ...waiting, hostItems: 3 })).toBe("cached");
	expect(
		rowsSource({ placeholder: false, hostItems: 3, status: "ready" }),
	).toBe("live");
});
