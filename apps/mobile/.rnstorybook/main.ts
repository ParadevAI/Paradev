import type { StorybookConfig } from "@storybook/react-native";

const main: StorybookConfig = {
	stories: [
		"../components/**/*.stories.?(ts|tsx)",
		"../screens/**/*.stories.?(ts|tsx)",
		"../modules/**/*.stories.?(ts|tsx)",
	],
};

export default main;
