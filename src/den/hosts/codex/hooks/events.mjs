import { readFileSync } from "node:fs";
import { audit, isAgentText } from "./reminders.mjs";

function patchTouchesAgentText(patch) {
	if (typeof patch !== "string") return false;
	return patch.split(/\r?\n/).some((line) => {
		const header =
			/^\*\*\* (?:Add File|Update File|Move to|Delete File): (.+)$/.exec(line);
		return header && isAgentText(header[1]);
	});
}

try {
	const event = JSON.parse(readFileSync(0, "utf8"));
	if (
		event.hook_event_name === "PreToolUse" &&
		event.tool_name === "apply_patch" &&
		patchTouchesAgentText(event.tool_input?.command)
	) {
		console.log(
			JSON.stringify({
				hookSpecificOutput: {
					hookEventName: "PreToolUse",
					additionalContext: audit,
				},
			}),
		);
	}
} catch (error) {
	console.error("Den hook:", error.message);
}
