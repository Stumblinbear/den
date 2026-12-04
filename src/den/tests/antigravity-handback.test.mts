import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { type TestContext, test } from "node:test";

const root = "f055873f-7074-4307-9c4e-9333b1fe7b10";
const parent = "1dedc640-644f-4616-8971-0d4ba2ef4dc1";
const implementer = "20b7caad-15a0-481f-b91f-0cd74fa5ef3d";
const second = "58ba493e-054c-4892-a91d-49ae4cd13bf5";

function fixture(t: TestContext) {
	const temp = mkdtempSync(join(tmpdir(), "den handback "));
	t.after(() => rmSync(temp, { recursive: true, force: true }));
	const hooks = join(temp, "hooks");
	for (const host of ["portable", "antigravity"]) {
		cpSync(new URL(`../hosts/${host}/hooks/`, import.meta.url), hooks, {
			recursive: true,
		});
	}
	const config = JSON.parse(
		readFileSync(
			new URL("../hosts/antigravity/hooks.json", import.meta.url),
			"utf8",
		),
	)["den-reminders"];
	for (const event of ["PreInvocation", "Stop"]) {
		assert.equal(config[event][0].command, "node ./hooks/events.mjs");
	}

	const brain = join(temp, "brain");
	function run(conversationId: string, values: Record<string, unknown>) {
		const artifactDirectoryPath = join(brain, conversationId);
		mkdirSync(artifactDirectoryPath, { recursive: true });
		const result = spawnSync(process.execPath, [join(hooks, "events.mjs")], {
			encoding: "utf8",
			input: JSON.stringify({
				rootConversationId: root,
				conversationId,
				artifactDirectoryPath,
				...values,
			}),
		});
		assert.equal(result.status, 0);
		assert.equal(result.stderr, "");
		return result.stdout.trim();
	}
	return {
		pre: (id: string) => run(id, { hookEventName: "PreInvocation" }),
		stop: (id: string, extra = {}) =>
			run(id, {
				hookEventName: "Stop",
				fullyIdle: true,
				terminationReason: "NO_TOOL_CALL",
				...extra,
			}),
		launch: (id: string, child: string, role = "den-implementer", extra = {}) =>
			run(id, {
				hookEventName: "PostToolUse",
				toolCall: { name: "invoke_subagent", args: { TypeName: role } },
				result:
					"Created the following subagent:\n" +
					JSON.stringify(
						{ conversationId: child, workspaceUris: [] },
						null,
						2,
					) +
					"\nThe subagent will send you a message.",
				...extra,
			}),
		hasState: (id: string) => existsSync(join(brain, id, ".den-hook-events")),
	};
}

test("Antigravity routes completed implementers to their launching parent only, including reawakened roles", (t) => {
	const { pre, stop, launch } = fixture(t);
	for (const child of [implementer, second]) {
		assert.equal(launch(parent, child), "{}");
		assert.equal(pre(child), "{}");
	}
	assert.equal(pre(parent), "{}");
	assert.equal(stop(implementer, { fullyIdle: false }), "{}");
	assert.equal(pre(parent), "{}");
	assert.equal(stop(second), "{}");
	assert.equal(stop(implementer), "{}");
	assert.equal(pre(root), "{}");
	const reports = pre(parent);
	assert.match(reports, /triage/);
	for (const id of [implementer, second]) assert.ok(reports.includes(id));
	assert.equal(pre(parent), "{}");
	assert.equal(stop(implementer), "{}");
	assert.equal(launch(parent, implementer), "{}");
	assert.equal(pre(parent), "{}");
	assert.equal(pre(implementer), "{}");
	assert.equal(pre(parent), "{}");
	assert.equal(stop(implementer), "{}");
	const resumed = pre(parent);
	assert.ok(resumed.includes(implementer));
	assert.ok(!resumed.includes(second));
});

test("Antigravity ignores failed, unbound and out-of-order stops without storing unrelated history", (t) => {
	const { pre, stop, launch, hasState } = fixture(t);
	assert.equal(
		launch(root, implementer, "den-implementer", { error: "failed" }),
		"{}",
	);
	assert.equal(launch(root, second, "den-reviewer"), "{}");
	for (const child of [implementer, second]) {
		assert.equal(pre(child), "{}");
		assert.equal(stop(child), "{}");
		assert.equal(hasState(child), false);
	}
	assert.equal(launch(root, "../escape"), "{}");
	assert.equal(hasState(root), false);

	assert.equal(launch(root, implementer), "{}");
	assert.equal(stop(implementer), "{}");
	assert.equal(pre(root), "{}");
	assert.equal(pre(implementer), "{}");
	assert.equal(stop(implementer, { terminationReason: "USER_CANCELED" }), "{}");
	assert.equal(stop(implementer), "{}");
	assert.equal(pre(root), "{}");
});
