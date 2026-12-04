export const audit =
	"Audit changes to instructions an agent follows using Den’s writing-for-agents skill.";

export const isAgentText = (path) =>
	typeof path === "string" &&
	/(^|\/)(?:agents|subagents|skills|rules|hooks|references|partials)\/|(?:^|\/)(?:AGENTS|CLAUDE|GEMINI|SKILL)\.md(?:\.hbs)?$/.test(
		path.replaceAll("\\", "/"),
	);
