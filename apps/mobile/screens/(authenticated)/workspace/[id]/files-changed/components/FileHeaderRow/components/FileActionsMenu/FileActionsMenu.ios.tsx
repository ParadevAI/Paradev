import {
	Host,
	Button as SwiftUIButton,
	Image as SwiftUIImage,
	Menu as SwiftUIMenu,
} from "@expo/ui/swift-ui";
import { frame } from "@expo/ui/swift-ui/modifiers";
import { useLingui } from "@lingui/react/macro";
import { useTheme } from "@/hooks/useTheme";
import type { FileActionsMenuComponent } from "./FileActionsMenu.types";

const SIZE = 32;

export const FileActionsMenu: FileActionsMenuComponent = ({
	onCopyPath,
	onViewFile,
	onAddComment,
	onDelete,
}) => {
	const { t } = useLingui();
	const theme = useTheme();
	return (
		<Host style={{ width: SIZE, height: SIZE }}>
			<SwiftUIMenu
				label={
					<SwiftUIImage
						systemName="ellipsis"
						color={theme.mutedForeground}
						size={16}
						modifiers={[frame({ width: SIZE, height: SIZE })]}
					/>
				}
			>
				<SwiftUIButton
					label={t({
						message: "Copy relative path",
					})}
					systemImage="doc.on.doc"
					onPress={onCopyPath}
				/>
				<SwiftUIButton
					label={t({
						message: "View file",
					})}
					systemImage="doc.text"
					onPress={onViewFile}
				/>
				<SwiftUIButton
					label={t({
						message: "Add file comment",
					})}
					systemImage="text.bubble"
					onPress={onAddComment}
				/>
				{onDelete ? (
					// biome-ignore lint/a11y/useValidAriaRole: SwiftUI button role, not ARIA
					<SwiftUIButton
						label={t({
							message: "Delete file",
						})}
						systemImage="trash"
						role="destructive"
						onPress={onDelete}
					/>
				) : null}
			</SwiftUIMenu>
		</Host>
	);
};
