import { afterAll, afterEach, describe, expect, mock, test } from "bun:test";

const reactActGlobal = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previousActEnvironment = reactActGlobal.IS_REACT_ACT_ENVIRONMENT;
reactActGlobal.IS_REACT_ACT_ENVIRONMENT = true;
const { cleanup, fireEvent, render, screen } = await import(
	"@testing-library/react"
);
const { AutoSwitchControl } = await import("./AutoSwitchControl");
type AutoSwitch = Parameters<typeof AutoSwitchControl>[0]["autoSwitch"];

afterEach(cleanup);
afterAll(() => {
	reactActGlobal.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
});

function renderControl(settings: {
	claude: boolean;
	codex: boolean;
	thresholdPercent: number;
}) {
	const mutate = mock((_settings: unknown) => {});
	const autoSwitch = {
		query: {
			data: { settings, thresholds: [80, 90, 95, 98], lastSwitch: null },
		},
		mutation: { mutate },
	} as unknown as AutoSwitch;
	render(<AutoSwitchControl agent="claude" autoSwitch={autoSwitch} />);
	return { mutate };
}

describe("AutoSwitchControl", () => {
	test("turning it on saves only this provider's toggle", () => {
		const { mutate } = renderControl({
			claude: false,
			codex: true,
			thresholdPercent: 95,
		});
		expect(screen.queryByLabelText("Quota threshold")).toBeNull();
		fireEvent.click(
			screen.getByRole("switch", { name: "Switch accounts when out of quota" }),
		);
		expect(mutate).toHaveBeenCalledTimes(1);
		expect(mutate.mock.calls[0]?.[0]).toEqual({
			claude: true,
			codex: true,
			thresholdPercent: 95,
		});
	});

	test("shows the threshold while on", () => {
		renderControl({ claude: true, codex: false, thresholdPercent: 90 });
		expect(screen.getByLabelText("Quota threshold").textContent).toContain(
			"90%",
		);
	});
});
