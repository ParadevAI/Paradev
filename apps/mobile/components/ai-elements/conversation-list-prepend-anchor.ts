import { Component } from "react";

interface PrependAnchorProps {
	keys: (string | undefined)[];
	scroller: () => HTMLElement | null;
}

type RowOffsets = Map<HTMLElement, number>;

function rowElements(scroller: HTMLElement): HTMLElement[] {
	return Array.from(
		scroller.firstElementChild?.children ?? [],
	) as HTMLElement[];
}

/** No browser anchors at the very top, and one without `overflow-anchor` never does. */
function browserAnchors(scroller: HTMLElement): boolean {
	return scroller.scrollTop > 0 && CSS.supports("overflow-anchor", "auto");
}

/** A class because only `getSnapshotBeforeUpdate` sees the layout that a commit replaces. */
export class PrependAnchor extends Component<PrependAnchorProps> {
	getSnapshotBeforeUpdate({ keys }: PrependAnchorProps): RowOffsets | null {
		const { keys: next } = this.props;
		if (next[0] === keys[0]) return null;
		const survivor = keys.findIndex((key) => next.includes(key));
		if (survivor < 0 || next.indexOf(keys[survivor]) < survivor) return null;
		const scroller = this.props.scroller();
		if (!scroller) return null;
		return new Map(rowElements(scroller).map((row) => [row, row.offsetTop]));
	}

	componentDidUpdate(
		_props: PrependAnchorProps,
		_state: unknown,
		offsets: RowOffsets | null,
	) {
		const scroller = this.props.scroller();
		if (!scroller || !offsets || browserAnchors(scroller)) return;
		const rows = rowElements(scroller);
		const added = rows.findIndex((row) => !offsets.has(row));
		const kept = rows.find((row, index) => index > added && offsets.has(row));
		if (!kept) return;
		scroller.scrollTop += kept.offsetTop - (offsets.get(kept) ?? 0);
	}

	render() {
		return null;
	}
}
