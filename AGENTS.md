# Agent instructions

These are for an agent that changes the CLI. One that uses it reads
[skills/arbol-cli/SKILL.md](skills/arbol-cli/SKILL.md).

Read [CONTRIBUTING.md](CONTRIBUTING.md) before you change anything: it has the commands, the map of folders and the rules
the CLI keeps.

## Work in this order

1. **See the problem.** Write a test in `src/tests/` that types the command and fails. `Machine`, in `src/tests/mod.rs`,
   gives it a server, a credential store and a terminal of its own. `cargo test --locked <name>` runs that test alone.
2. **Find whose it is.** A name, a description, a field or a permission that is wrong in the API is corrected there:
   say so, and do not work around it here. A command that reads badly is a rule in `generation/`.
3. **Make the smallest change** that solves it, in short and direct code. Leave what is around it as it is.
4. **Read what it prints**, on stdout and on stderr, in a terminal and with `--json`. An agent decides what to do next
   from `reason` and `next`, so a failure must say what went wrong and how to go on.
5. **Run `bun run verify:with-tests`**, and say in the pull request what ran and what did not.

## Rules

- Never edit `generated/`, and never write a command for an operation of the API by hand.
- Never skip, weaken or delete a test to pass.
- Never try a change with a person's login: the API holds real patients' data. Use `Machine`, or `--dry-run`, which shows
  a request without sending it and needs no login.
- Never write a patient's data, a credential, or the name of a customer, a person, a private repository or an internal
  host in code, tests, commits or pull requests. Invent them: `Clínica Sur`, `ana@example.com`, document `1234567`.
- Ask before you add a limit or a refusal, telemetry, or a request to a host the CLI does not call today.
- Do not change a version, publish to npm, or start the Generate or Publish workflow, unless a person asks you to.
- Keep the conditions of the workflows: a draft, a title that starts with `WIP`, a `wip` label and a change of documents
  alone start no checks, and no check is required to merge.
- If you find a vulnerability, tell the person you work for and follow [SECURITY.md](SECURITY.md). Do not describe it in
  a commit, an issue or a pull request.

`src/auth/` decides where a credential goes, and `src/api/call.rs` whether a change is sent again. A mistake there costs
the most: read all of what calls the code you change.
