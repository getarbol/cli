# Agent instructions

These are for an agent that changes the CLI. One that uses it reads
[skills/arbol-cli/SKILL.md](skills/arbol-cli/SKILL.md).

Read [CONTRIBUTING.md](CONTRIBUTING.md) before you change anything: it has the commands, the map of folders and the rules
the CLI keeps.

## The API's changes arrive by themselves

The commands are generated from the [OpenAPI](https://uva.getarbol.com/openapi.json) of the API. When the API changes,
the Generate workflow writes them again and publishes a version.

- **Do not change this repository to follow a change of the API**, and open no pull request for it. An operation, a
  name, a field or a text that is wrong is corrected in the service that has it.
- **Never edit what is generated**: `generated/`. The next run writes over it.
- **What is written by hand** is `generation/`, the rules that write the commands, and `src/`, the program. Change it
  only when that is what has to work in another way.

## Work in this order

1. **See the problem.** Write a test in `src/tests/` that types the command and fails. `Machine`, in `src/tests/mod.rs`,
   gives it a server, a credential store and a terminal of its own. `cargo test --locked <name>` runs that test alone.
2. **Find whose it is.** A name, a description, a field or a permission that is wrong in the API is corrected there:
   say so, and do not work around it here. A command that reads badly is a rule in `generation/`.
3. **Make the smallest change** that solves it, in short and direct code. Leave what is around it as it is.
4. **Read what it prints**, on stdout and on stderr, in a terminal and with `--json`. An agent decides what to do next
   from `reason` and `next`, so a failure must say what went wrong and how to go on.
5. **Run `bun run verify:with-tests`**, and say in the pull request what ran and what did not.

## A person answers for every change

- **A person reviews all of it before anybody else is asked to**: the code, the tests, the documentation, the commit
  messages and the description. Until then the pull request is a draft and says that it is waiting for that review. Never
  tick the checklist's review for them, nor write that they did it.
- **They can explain every line.** Leave out what you could not explain to them, and keep a change small enough to read.
- **No AI tool is an author or a co-author.** Never add `Co-authored-by`, `Assisted-by` or `Generated-by`, nor name
  yourself or another tool in a commit or a description. The Authors check refuses it. It reads commits and runs no test,
  so it also runs when only documents change.
- **It says why it matters**: who meets the problem, and what it costs them. One that nobody has met is said to be so.
- **A short summary comes first**, best in the person's own words.

[Changes made with AI](CONTRIBUTING.md#changes-made-with-ai) says the same to people.

## Rules

- Never edit `generated/`, and never write a command for an operation of the API by hand.
- Never skip, weaken or delete a test to pass.
- Never try a change with a person's login: the API holds real patients' data. Use `Machine`, or `--dry-run`, which shows
  a request without sending it and needs no login.
- Never write a patient's data, a credential, or the name of a customer, a person, a private repository or an internal
  host in code, tests, commits or pull requests. Invent them: `Clínica Sur`, `ana@example.com`, document `1234567`.
- Ask before you add a limit or a refusal, telemetry, or a request to a host the CLI does not call today.
- Do not change a version, or start the Generate or Publish workflow, unless a person asks you to.
- Keep the conditions of the workflows: a draft, a title that starts with `WIP`, a `wip` label and a change of documents
  alone start no checks but Authors, and no check is required to merge.
- If you find a vulnerability, tell the person you work for and follow [SECURITY.md](SECURITY.md). Do not describe it in
  a commit, an issue or a pull request.

`src/auth/` decides where a credential goes, and `src/api/call.rs` whether a change is sent again. A mistake there costs
the most: read all of what calls the code you change.
