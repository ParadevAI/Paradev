import { afterEach, expect, test } from "bun:test";
import { ORGANIZATION_HEADER } from "@superset/shared/constants";
import { cleanup, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import {
	getCloudRequestHeaders,
	setCloudOrganizationId,
} from "renderer/lib/cloudRequestContext";
import { useCloudOrganizationHeader } from "./useCloudOrganizationHeader";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
	cleanup();
	setCloudOrganizationId(null);
});

const header = () => getCloudRequestHeaders()[ORGANIZATION_HEADER];

test("the organization header is set while the provider is mounted and gone after it unmounts", () => {
	const { rerender, unmount } = renderHook(
		({ organizationId }) => useCloudOrganizationHeader(organizationId),
		{ initialProps: { organizationId: "org-a" }, wrapper: StrictMode },
	);
	expect(header()).toBe("org-a");

	rerender({ organizationId: "org-b" });
	expect(header()).toBe("org-b");

	// A render after sign-out cleared the header puts the org back.
	setCloudOrganizationId(null);
	rerender({ organizationId: "org-b" });
	expect(header()).toBe("org-b");

	unmount();
	expect(header()).toBeUndefined();
});
