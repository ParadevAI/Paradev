import { afterAll, afterEach, expect, test } from "bun:test";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import type { ShareLoad } from "../../../types";

registerDom();
afterAll(unregisterDom);
mockNative({
	"@/screens/(authenticated)/components/ShareAccess/components/ValueMenu": {
		ValueMenu: () => null,
	},
});
const { cleanup, render } = await import("@testing-library/react");
const { InviteSuggestions } = await import("./InviteSuggestions");

afterEach(cleanup);

const show = (state: ShareLoad["state"]) =>
	render(
		<InviteSuggestions
			items={[{ kind: "blocked" }]}
			load={{ state, retry: () => {} }}
			searching
			organizationName="Northwind"
			roles={[]}
			roleOf={() => "view"}
			showInvalidError={false}
			onToggle={() => {}}
			onPickRole={() => {}}
			onInvalidPress={() => {}}
		/>,
	);

test("suggestions wait for the members, and a failure is not an answer", () => {
	let view = show("pending");
	expect(view.queryByRole("progressbar")).not.toBeNull();
	expect(view.queryByText(/Only Northwind admins/)).toBeNull();
	cleanup();

	view = show("failed");
	expect(view.queryByText("Could not load members.")).not.toBeNull();
	expect(view.queryByText(/Only Northwind admins/)).toBeNull();
	cleanup();

	view = show("ready");
	expect(view.queryByText(/Only Northwind admins/)).not.toBeNull();
});
