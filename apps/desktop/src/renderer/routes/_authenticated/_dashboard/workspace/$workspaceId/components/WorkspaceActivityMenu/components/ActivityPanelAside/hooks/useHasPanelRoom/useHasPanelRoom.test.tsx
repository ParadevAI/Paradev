import { afterEach, expect, test } from "bun:test";
import { useCallback, useEffect, useState } from "react";
import { useHasPanelRoom } from "./useHasPanelRoom";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { cleanup, render } = await import("@testing-library/react");

afterEach(cleanup);

function Pane({ width, log }: { width: number; log: string[] }) {
	const [host, setHost] = useState<HTMLElement | null>(null);
	const ref = useCallback(
		(node: HTMLElement | null) => {
			if (node) {
				Object.defineProperty(node, "clientWidth", {
					get: () => {
						log.push("measure");
						return width;
					},
				});
			}
			setHost(node);
		},
		[width, log],
	);
	useEffect(() => {
		if (host) log.push("passive effects");
	}, [host, log]);
	const hasRoom = useHasPanelRoom(host);
	return <div ref={ref} data-has-room={hasRoom} />;
}

test("a pane knows if the panel fits before the first frame", () => {
	const hasRoom = (width: number) => {
		const log: string[] = [];
		const { container } = render(<Pane width={width} log={log} />);
		expect(log.slice(0, 2)).toEqual(["measure", "passive effects"]);
		return (container.firstChild as HTMLElement).dataset.hasRoom;
	};
	expect(hasRoom(1600)).toBe("true");
	expect(hasRoom(900)).toBe("false");
});
