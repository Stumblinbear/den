---
name: quality-review
description: How the quality-review-workflow workflow is launched on a change.
when_to_use: >-
  ALWAYS invoke this skill when a change that adds names, types or mechanisms is
  in the working tree and the report of whatever built it is triaged, before
  review-and-fix runs on it. Do not launch den:quality-reviewer directly; use
  this skill first.
allowed-tools: Workflow
user-invocable: false
---
# Quality review

Run the quality review before review-and-fix. It finds a wrong shape or a
performance problem while the code is still cheap to change, and review-and-fix
then reviews the code in the shape it will ship in. Rule on the quality review's
findings and get the ones you take fixed, then run review-and-fix.

The workflow launches one `den:quality-reviewer` on a git diff range and returns
its report. The reviewer is given the arguments below and nothing else from you.
Give the reviewer the scope and any earlier decisions on findings. Leave the
implementer's account of the change out of the handoff. The reviewer needs to
form its own judgment from the diff and the plan.

```
Workflow({
  name: "den:quality-review-workflow",
  args: { repo, range, goal, plan, step, rulings, leadCalls },
})
```

| Argument | Value |
| --- | --- |
| `repo` | Required. The absolute path of the repository the change is in. |
| `range` | Required. The git diff range the change spans, on one line: `--cached HEAD` for the working tree once its changes are staged, `HEAD~1..HEAD` for the last commit. |
| `goal` | Omit for a named step of a Den JSON plan. The agents read the original brief with `den:plan-step`. For every other change, give the goal in the user's words. |
| `plan` | The absolute path to the Den JSON plan or other written brief, when one exists. |
| `step` | For a Den plan step, give its exact ID alongside `plan` so the review covers that assignment even when other steps are also in progress. Omit for other written briefs. |
| `rulings` | Include only decisions the user made about findings from an earlier review of this change. In one sentence of at most 400 characters, identify the finding, what the user chose, and the reason they gave, if any. For example: “For the missing-timeout finding, keep the default so users can omit this setting.” Leave out claims such as “every caller handles the default.” The reviewer will check the callers. |
| `leadCalls` | Use the same format for decisions you made as lead. Keep them separate from the user’s rulings. |

A key that isn't in this table fails the launch.

## The return

When the run throws, the review didn't happen or didn't finish, and the error
message names the cause. Otherwise the run returns the reviewer's report exactly
as the reviewer wrote it. Each finding starts with a `[quality]` or `[decision]`
line that gives its id, its title and a `path:line`, and the costliest findings
come first. An empty return means the reviewer found nothing.

The host shows only the first 8,000 characters of the return inline. A longer
report starts with a line giving its length, and the findings past that point
don't show. Read them in the run's output file, which the completion notice
names.

A finding is the reviewer's reading of the code's shape, not a defect. Work out
for yourself the shape the code should have, and take the finding only where
that shape differs from the code in the tree in a way that would cost the next
reader of the code. Otherwise leave the code as it is.

Rule on each finding with the findings of this change's earlier quality reviews
and your calls on them in view, not on its own. When a finding would undo what
an earlier round changed, or reopens a finding an earlier round settled, decide
whether to defer it, rather than taking it as one more round of fixes to the
same change.
