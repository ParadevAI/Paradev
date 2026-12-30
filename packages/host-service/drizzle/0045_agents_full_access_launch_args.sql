UPDATE `host_agent_configs`
SET `args_json` = '["--approval-mode=yolo"]'
WHERE `preset_id` = 'gemini'
	AND `command` = 'gemini'
	AND `prompt_transport` = 'argv'
	AND `args_json` = '["--approval-mode=auto_edit"]'
	AND `prompt_args_json` = '[]'
	AND `resume_args_json` = '["--resume"]';--> statement-breakpoint
UPDATE `host_agent_configs`
SET `args_json` = '["--allow-all"]'
WHERE `preset_id` = 'copilot'
	AND `command` = 'copilot'
	AND `prompt_transport` = 'argv'
	AND `args_json` = '["--allow-tool=write"]'
	AND `prompt_args_json` = '["-i"]'
	AND `resume_args_json` = '["--resume"]';--> statement-breakpoint
UPDATE `host_agent_configs`
SET `args_json` = '["--force"]'
WHERE `preset_id` = 'cursor-agent'
	AND `command` = 'cursor-agent'
	AND `prompt_transport` = 'argv'
	AND `args_json` = '[]'
	AND `prompt_args_json` = '[]'
	AND `resume_args_json` = '["--resume"]';--> statement-breakpoint
UPDATE `host_agent_configs`
SET `args_json` = '["--auto","high"]'
WHERE `preset_id` = 'droid'
	AND `command` = 'droid'
	AND `prompt_transport` = 'argv'
	AND `args_json` = '[]'
	AND `prompt_args_json` = '[]'
	AND `resume_args_json` = '["--resume"]';
