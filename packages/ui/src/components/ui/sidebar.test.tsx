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
});
