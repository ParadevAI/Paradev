UPDATE `host_agent_configs`
SET `args_json` = '["--dangerously-skip-permissions"]'
WHERE `preset_id` = 'agy'
	AND `command` = 'agy'
	AND `prompt_transport` = 'argv'
	AND `args_json` = '["--mode","accept-edits"]'
	AND `prompt_args_json` = '["-i"]'
	AND `resume_args_json` = '["--conversation"]';
