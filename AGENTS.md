# SkillMallow workflow

For each working feature, run the relevant checks, review the diff, and commit
that feature separately with its tests and any related documentation. Leave
unrelated edits, local skill data, credentials, and build outputs out of the commit.
Check staged files and Git attribution for private data before each public push.

Push each feature commit separately to the GitHub repository
`om-marjive/skillmallow` before starting the next feature. Verify that the
remote branch contains the commit. If a check or push fails, report what
remains local and preserve the existing history.
