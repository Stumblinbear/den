---
name: plan-page
description: Renders a plan file as one page and sends it to the user.
---
# A plan as a page

From the project being reviewed, run the bundled script with Node 22.6 or newer:

`node --experimental-strip-types "<this skill directory>/../../scripts/plan-page.mts" --workspace-page "<skill arguments>"`

Resolve the script from this SKILL.md. Pass the user’s entire argument as one
argument. Return the generated HTML path as a clickable local link with the
counts printed by the script. If the script reports a problem, give the reason;
correct any mistake in a plan this session wrote before delivering it.
