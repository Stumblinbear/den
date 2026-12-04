---
name: review-and-fix
description: >-
  How the review-and-fix-workflow workflow is launched on the working tree.
  ALWAYS invoke this skill when a change in the working tree is ready for
  review. Do not launch den-reviewer, den-finding-fixer, den-closure-verifier or
  den-comment-reviewer on a change directly; use this skill first.
---
# Review and fix

Run the workflow once all of these hold:

- the change is in the working tree;
- you have triaged the report of whatever built the change;
- when the change adds names, types or mechanisms, its quality review
  (`den:quality-review`) has run, and you have ruled on its findings and had the
  ones you took fixed.

The workflow reviews the working tree against HEAD. Start when earlier steps
have landed with the user’s approval and the working tree holds this step’s
change.

Run the following script from the project with the arguments below as JSON.
Use `-` to read JSON from standard input, or keep the arguments and replies in a
Git-ignored location. Resolve the script relative to this installed skill:

```
node "<skill directory>/../../scripts/review.mjs" start review-and-fix "<args.json>"
```

For each request returned, launch its named standing role in a fresh context.
Use the requested `agent_type`. Select a fresh context explicitly when the
spawn tool offers a context option (`fork_turns: "none"` on Codex Desktop).
Send the generated message verbatim. Save its response as JSON (a JSON string
for a text-only role). Submit it with the returned run directory and request ID:

```
node "<skill directory>/../../scripts/review.mjs" submit "<run>" "<request ID>" "<response.json>"
```

Run subsequent calls from the same writable checkout. Continue until the runner
returns a result, then invoke Den’s triage skill.
Show the linked findings page and summarize only items needing a ruling. If a
role is unavailable or returns an invalid report, report the incomplete run.
`next "<run>"` retrieves the pending request or completed result after a pause. If that request already has a running agent, wait for its reply.

| Argument | Value |
| --- | --- |
| `repo` | Required. The absolute path of the repository whose working tree is reviewed. |
| `goal` | Omit for a named step of a Den JSON plan. The agents read the original brief with `den:plan-step`. For every other change, give the goal in the user's words. |
| `plan` | The absolute path to the Den JSON plan or other written brief, when one exists. |
| `step` | For a Den plan step, give its exact ID alongside `plan` so the review covers that assignment even when other steps are also in progress. Omit for other written briefs. |
| `rulings` | Include only decisions the user made about findings from an earlier review of this change. In one sentence of at most 400 characters, identify the finding, what the user chose, and the reason they gave, if any. For example: “For the missing-timeout finding, keep the default so users can omit this setting.” Leave out claims such as “every caller handles the default.” The reviewer will check the callers. |
| `leadCalls` | Use the same format for decisions you made as lead. Keep them separate from the user’s rulings. |
| `since` | On every run of the step after its first `clean` return: the tree id that the `snapshot` command of the step's last `clean` return printed. Leave it out until the step has had a `clean` return. |

A key that isn't in this table fails the launch.

## The return

When the run throws, it didn't finish, which is a different outcome from an
`open` return. The error message names the cause.

`status` is `clean` when the verifier closed every finding the run set out to
fix and the fixes introduced no finding at P0, P1 or P2. Otherwise it is `open`.
`status`, `carried` and `passes` are always in the return, and a `clean` return
also carries `snapshot`, the command whose output `since` takes. Every other key
appears only when it holds something:

- `reviewPage`, when present: link the local annotated diff. Summarize each item
  that needs a ruling by ID, title and disposition. Its evidence is on the page
  and in the full report for the fixer.
- `open`: the findings the run couldn't close, each in full, with its `verdict`
  and the verifier's `reason`. The verdict is one of these:
  - REOPENED: the second fix pass didn't close the finding, or the run stopped
    after the first pass on a finding the fixes introduced.
  - NEEDS-DECISION: only a ruling can settle the finding, including what becomes
    of any fix for it that is already in the tree.
- `introduced`: the findings at P0, P1 or P2 that the fixes introduced, each in
  full. The run stopped as soon as they were found.
- `decisions`: the decision findings of the reviewer and of the verifier, each
  in full, for the user to decide.
- `deferred`: the P3 findings, each in full. When the reviewer wrote a failing
  test for one, the test is still in the tree, and the finding's evidence names
  it.
- `comment`, on a `clean` run only: the comment pass's `counts` and its `gaps`.
  A gap is a comment the pass kept although no code it read shows that the
  comment's claim holds.
- `carried`: what the fixers declared, which is their `deviations`, their
  `choices` (each giving what the fixer `chose` and what it chose that `over`)
  and their `unsure` items, along with the `preExisting` findings. Triage it the
  way you triage an implementer's report.
- `passes`: the run's own account of what it did, one record per fix pass. Each
  record lists the pass's findings with their verdicts, and the verifier's
  reason for every verdict other than CLOSED.

Read what the run did from `passes`, and leave the agents' transcripts and the
run's journal closed. The return holds every item exactly as its writer wrote
it, and a ruling or a triage turns on those exact words, so the transcripts have
nothing to add.

## Ruling the return

Triage the return as one list, and make your own call on each item in it. A
finding the run fixed and the verifier closed needs no call.

Send every call that changes the tree to one fixer in one brief: a finding left
open, a decision finding ruled to be fixed, and the `deferred` findings you
choose to fix. A problem one finding names is often written in more places than
the line it cites, and the items came from one read of the change. A fixer given
the items one at a time fixes each cited line and leaves the other copies of the
problem in place.

Defer a finding when it lies outside what the change depends on, or when no
input that can reach the code triggers it. How long the defect has been in the
code is no reason to defer it.
