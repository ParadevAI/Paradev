import { afterAll, afterEach, expect, test } from "bun:test";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import type { ShareLoad } from "../../../types";

registerDom();
afterAll(unregisterDom);
mockNative();
const { cleanup, fireEvent, render } = await import("@testing-library/react");
const { generalAccess, PAGE_ROLES } = await import("../../../fixtures");
const { ShareAccessContent } = await import("./ShareAccessContent");

afterEach(cleanup);

const show = (load: ShareLoad) =>
	render(
		<ShareAccessContent
			linkUrl={null}
			owner={null}
			load={load}
			currentUserId="user_maya"
			grantees={[]}
			canManage={false}
			readOnlyNote=""
			roles={PAGE_ROLES}
			general={generalAccess("just_me")}
			onInvite={() => {}}
			onOpenGeneral={() => {}}
			onOpenGrantee={() => {}}
		/>,
	);

test("pending shows loading and not an access level", () => {
	const view = show({ state: "pending", retry: () => {} });
	expect(view.queryByRole("progressbar")).not.toBeNull();
	expect(view.queryByText("Only people invited")).toBeNull();
});

test("failed says it could not check and offers a retry", () => {
	let retries = 0;
	const view = show({
		state: "failed",
		retry: () => {
			retries += 1;
		},
	});
	expect(view.queryByText("Only people invited")).toBeNull();
	expect(view.queryByText("Could not check who has access")).not.toBeNull();
	fireEvent.click(view.getByText("Try again"));
	expect(retries).toBe(1);
});
