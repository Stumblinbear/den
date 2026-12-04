---
name: plan-step
description: >-
  Reads one step of a plan; the argument is the plan's JSON path, then the
  step's ID.
---
# A step of a plan

Below are the parts of the plan that hold for every step, such as its goal and
constraints, then each step the first line names, in full, with what it relies
on. If the plan or the step could not be read, only the reason is below.

The first line also lists every problem found in the plan, such as a step with
no ID, and every file the plan points to that could not be read. Report each one
to whoever gave you the plan, since the plan is theirs to fix.

From the project being reviewed, run the bundled script with Node 22.6 or newer:

`node --experimental-strip-types "<this skill directory>/../../scripts/plan-step.mts" "<skill arguments>"`

Resolve the script from this SKILL.md. Pass the user’s entire argument as one
argument. Read its output before acting on the plan step.
