Before using code for high-level project navigation, call
`follow_link global:skill:reading-documentation` and follow it. Read the project
documentation first. Use code for low-level implementation details.

After changing code, call `follow_link global:skill:writing-documentation` and
complete its post-code pass before claiming completion. Correct verified
documentation errors in the same task.

Before writing or revising prose, call `follow_link global:skill:writing` and
follow it. This applies to user-facing output, documentation, comments, plans,
reviews, and interface text.

Never read a secret's value into your context. Secrets include private keys,
credentials, tokens, and decrypted secret files. Examples are
`secrets/keys.txt`, `sops decrypt` output, files under `/run/secrets/`, `.env`
files, and SSH private keys. Never read such a file, and never run a command
whose output contains a secret's value. You may inspect metadata such as paths,
permissions, and Git status. When a task needs a secret's value, ask the user to
run that step.
