import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { SidebarMenuSkeleton } from "./sidebar";

function renderSkeletons() {
	return renderToStaticMarkup(
		<>
			<SidebarMenuSkeleton />
			<SidebarMenuSkeleton showIcon />
			<SidebarMenuSkeleton />
			<SidebarMenuSkeleton />
		</>,
	);
}

describe("SidebarMenuSkeleton", () => {
	test("renders the same widths on every render", () => {
		expect(renderSkeletons()).toBe(renderSkeletons());
	});

	test("keeps each width between 50% and 90%", () => {
		const widths = [
			...renderSkeletons().matchAll(/--skeleton-width:(\d+)%/g),
		].map((match) => Number(match[1]));
		expect(widths).toHaveLength(4);
		for (const width of widths) {
			expect(width).toBeGreaterThanOrEqual(50);
			expect(width).toBeLessThan(90);
		}
	});
});
