---
name: writing-a-skill
description: >-
  How a skill is written, from the listing line the model routes on to the body
  it loads and the test that shows the trigger fires. ALWAYS invoke this skill
  when creating or editing a SKILL.md, its frontmatter, or a reference under it,
  and when a skill is not invoked where it should be. Do not write or change a
  skill directly; use this skill first.
---
# Writing a skill

Put the purpose and invocation conditions in the description. Use the body for
the decisions and procedure the agent needs after selection. Link each
supporting file from the skill with its purpose. Resolve bundled scripts from
the installed skill directory.

Test the installed skill with a matching request, a nearby nonmatching one, and
an ambiguous one in fresh sessions. Check which skill was selected and whether
the result served the request.
