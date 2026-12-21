---
description: Conform comments in the current diff or an explicit scope to the house style
argument-hint: "[scope]"
---

Review and conform the comments in this scope:

$ARGUMENTS

When the scope above is empty, use the comments added, deleted, or modified in
`git diff HEAD`. When the scope names a file, review every comment in that
file.

Load [[skill:writing-comments]] with the `Skill` tool and follow it. Identify
only comments in the requested scope, read enough surrounding code and real
dependencies to establish intent, and classify each comment.

Work deletion-first. Delete comments that do not earn a line, then shorten,
rewrite, relocate, or split the rest. Enforce the one-line target and two-line
ceiling for ordinary prose. Preserve functional directives and legal or
generated provenance verbatim, and classify adjacent human prose separately.

Change comments only, never code logic. If intent cannot be established, leave
the comment unchanged and report the ambiguity instead of guessing. Finish with
counts of comments deleted, shortened, retained, relocated or split, and
exempted.
