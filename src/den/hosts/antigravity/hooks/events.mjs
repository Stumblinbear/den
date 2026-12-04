import {
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join } from "node:path";
import {
	consume,
	digest,
	flag,
	isImplementer,
	onReturn,
} from "./handbacks.mjs";
import { audit, isAgentText } from "./reminders.mjs";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const state = ".den-hook-events";
const parentPrefix = "parent.";
const returnedPrefix = "returned.";

function launchedImplementer(event) {
	const args = event.toolCall.args;
	const role =
		args?.TypeName ??
		(args?.Subagents?.length === 1 ? args.Subagents[0]?.TypeName : null);
	if (!isImplementer(role) || typeof event.result !== "string") return;
	// CLI 1.5.23 wraps the created agent's JSON descriptor in prose.
	const match = /^Created the following subagent:\s*(\{[\s\S]*?^\})/m.exec(
		event.result,
	);
	if (!match) return;
	const child = JSON.parse(match[1]).conversationId;
	if (typeof child === "string" && uuid.test(child)) return child;
}

function boundParent(dir) {
	let entries;
	try {
		entries = readdirSync(dir);
	} catch (error) {
		if (error.code === "ENOENT") return;
		throw error;
	}
	const parents = entries.filter(
		(name) =>
			name.startsWith(parentPrefix) &&
			uuid.test(name.slice(parentPrefix.length)),
	);
	if (parents.length === 1) return parents[0].slice(parentPrefix.length);
}

function hookOutput(event) {
	let artifacts = event.artifactDirectoryPath;
	if (typeof artifacts !== "string" || !event.conversationId) return {};
	if (artifacts.startsWith("~/"))
		artifacts = join(homedir(), artifacts.slice(2));
	if (!isAbsolute(artifacts)) return {};
	const dir = join(artifacts, state);
	const self = event.conversationId;
	const routed =
		typeof self === "string" && uuid.test(self) && basename(artifacts) === self;
	const auditFlag = `${digest(self)}.audit`;

	if (event.hookEventName === "PostToolUse") {
		if (event.error) return {};
		const tool = event.toolCall;
		if (tool?.name === "invoke_subagent" && routed) {
			const child = launchedImplementer(event);
			if (child && child !== self) {
				mkdirSync(dir, { recursive: true, mode: 0o700 });
				mkdirSync(join(dirname(artifacts), child, state, parentPrefix + self), {
					recursive: true,
					mode: 0o700,
				});
			}
		}
		if (
			["write_file", "edit_file"].includes(tool?.name) &&
			isAgentText(tool.args?.Path)
		) {
			flag(dir, auditFlag);
		}
		return {};
	}
	if (event.hookEventName !== "PreInvocation" && event.hookEventName !== "Stop")
		return {};

	const parent =
		routed && self !== event.rootConversationId && boundParent(dir);
	if (parent) {
		const binding = join(dir, parentPrefix + parent);
		if (event.hookEventName === "PreInvocation") {
			flag(binding, "working");
		} else if (event.fullyIdle === true) {
			const working = join(binding, "working");
			if (event.terminationReason === "NO_TOOL_CALL" && !event.error) {
				// Moving the active turn to its parent's inbox also consumes it.
				// Another Stop cannot deliver it again until the child runs again.
				try {
					renameSync(
						working,
						join(dirname(artifacts), parent, state, returnedPrefix + self),
					);
				} catch (error) {
					if (error.code !== "ENOENT") throw error;
				}
			} else {
				rmSync(working, { force: true });
			}
		}
	}
	if (event.hookEventName !== "PreInvocation") return {};
	const pending = consume(
		dir,
		(name) =>
			name === auditFlag ||
			(routed &&
				name.startsWith(returnedPrefix) &&
				uuid.test(name.slice(returnedPrefix.length))),
	);
	const returned = pending
		.filter((name) => name !== auditFlag)
		.map((name) => name.slice(returnedPrefix.length))
		.sort();
	const messages = [];
	if (returned.length)
		messages.push(
			onReturn +
				"\nCompleted implementer conversations: " +
				returned.join(", "),
		);
	if (pending.includes(auditFlag)) messages.push(audit);
	return messages.length
		? {
				injectSteps: messages.map((message) => ({
					systemMessage: { systemMessage: message },
				})),
			}
		: {};
}

try {
	console.log(JSON.stringify(hookOutput(JSON.parse(readFileSync(0, "utf8")))));
} catch (error) {
	console.error("Den hook:", error.message);
	console.log("{}");
}
