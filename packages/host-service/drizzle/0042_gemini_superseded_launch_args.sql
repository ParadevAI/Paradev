UPDATE `host_agent_configs`
SET `args_json` = '["--approval-mode=yolo"]'
WHERE `preset_id` = 'gemini'
	AND `command` = 'gemini'
	AND `prompt_transport` = 'argv'
	AND `args_json` = '["--approval-mode=auto_edit"]'
	AND `prompt_args_json` = '[]'
	AND `resume_args_json` = '["--resume"]';
