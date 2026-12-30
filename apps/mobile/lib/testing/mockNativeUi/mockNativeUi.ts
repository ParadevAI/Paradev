import { mock } from "bun:test";
import { i18n } from "@superset/i18n";
import {
	createContext,
	createElement,
	Fragment,
	type ReactNode,
	useContext,
} from "react";

interface Props {
	children?: ReactNode;
}

const Inline = ({ children }: Props) => createElement("span", null, children);
const Block = ({ children }: Props) => createElement("div", null, children);
const Nothing = () => null;

const Open = createContext({ open: false, toggle: () => {} });

function Collapsible({
	children,
	open = false,
	onOpenChange,
}: Props & { open?: boolean; onOpenChange?: (open: boolean) => void }) {
	const toggle = () => onOpenChange?.(!open);
	return createElement(Open.Provider, { value: { open, toggle } }, children);
}

function CollapsibleTrigger({
	children,
	disabled,
}: Props & { disabled?: boolean }) {
	const { toggle } = useContext(Open);
	return createElement(
		"button",
		{ disabled, onClick: toggle, type: "button" },
		children,
	);
}

function CollapsibleContent({ children }: Props) {
	return useContext(Open).open ? createElement(Block, null, children) : null;
}

const animation = { duration: () => animation };

/**
 * DOM stand-ins for the native UI layer, which bun cannot load. Call it after
 * `registerDom` and import the component under test after it.
 */
export function mockNativeUi(): void {
	i18n.loadAndActivate({ locale: "en", messages: {} });
	mock.module("react-native-reanimated", () => ({
		default: { Text: Inline, View: Block },
		FadeIn: animation,
		FadeOut: animation,
		useAnimatedStyle: () => ({}),
		useDerivedValue: () => ({ value: 0 }),
		withTiming: (value: unknown) => value,
	}));
	mock.module("lucide-react-native", () => ({
		ArrowRightLeft: Nothing,
		Brain: Nothing,
		BrainIcon: Nothing,
		ChevronDownIcon: Nothing,
		ChevronRightIcon: Nothing,
		FilePen: Nothing,
		FileText: Nothing,
		Globe: Nothing,
		Search: Nothing,
		SquareTerminal: Nothing,
		Trash2: Nothing,
		TriangleAlertIcon: Nothing,
		Wrench: Nothing,
		XCircleIcon: Nothing,
	}));
	mock.module("@lingui/react/macro", () => ({
		Plural: ({
			value,
			one,
			other,
		}: {
			value: number;
			one: string;
			other: string;
		}) => (value === 1 ? one : other).replace("#", String(value)),
		Trans: ({ children }: Props) => createElement(Fragment, null, children),
	}));
	mock.module("@/components/ui/collapsible", () => ({
		Collapsible,
		CollapsibleContent,
		CollapsibleTrigger,
	}));
	mock.module("@/components/ui/icon", () => ({ Icon: Nothing }));
	mock.module("@/components/ui/text", () => ({
		Text: Inline,
		TextClassContext: createContext(undefined),
	}));
	mock.module("@/components/ai-elements/braille-spinner", () => ({
		BrailleSpinner: Nothing,
	}));
	mock.module("@/components/ai-elements/message", () => ({
		MessageResponse: Block,
	}));
	mock.module("@/components/ai-elements/shimmer", () => ({ Shimmer: Inline }));
}
