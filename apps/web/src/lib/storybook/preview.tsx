import type { Decorator, Preview } from "@storybook/react-vite";
import { Toaster } from "@superset/ui/sonner";
import { guardPageLeave } from "./leave-page-guard";
import { WebStoryContext, type WebStoryParameters } from "./story-context";
import { WEB_TITLE_PREFIX } from "./title-prefix";
import { StoryTRPCProvider } from "./trpc-react";

const withWebStandIns: Decorator = (Story, context) => {
	const isWebStory = context.title.startsWith(`${WEB_TITLE_PREFIX}/`);
	guardPageLeave(isWebStory);
	if (!isWebStory) return <Story />;
	const parameters: WebStoryParameters = context.parameters.web ?? {};
	return (
		<WebStoryContext value={parameters}>
			<StoryTRPCProvider answers={parameters.trpc ?? {}}>
				<div className="min-h-screen bg-background font-sans text-foreground antialiased">
					<Story />
				</div>
				<Toaster theme={context.globals.theme === "light" ? "light" : "dark"} />
			</StoryTRPCProvider>
		</WebStoryContext>
	);
};

const preview: Preview = {
	decorators: [withWebStandIns],
};

export default preview;
