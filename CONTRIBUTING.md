# Contributing

You need [Rust](https://rustup.rs), whose version `rust-toolchain.toml` sets, and [Bun](https://bun.sh). You need no
Arbol account. Report a vulnerability in private, as [SECURITY.md](SECURITY.md) says, and never in an issue or a pull
request. The [code of conduct](CODE_OF_CONDUCT.md) applies everywhere the project is discussed.

```bash
bun install --frozen-lockfile
```

```bash
bun run verify:with-tests
```

| Command             | What it does                                                                  |
| ------------------- | ----------------------------------------------------------------------------- |
| `cargo run -- …`    | Run the CLI from source                                                       |
| `bun run openapi`   | Download the API's OpenAPI                                                    |
| `bun run generate`  | Write `generated/` from it                                                    |
| `bun run verify`    | Check types, format and lint, and build. CI runs this one                     |
| `bun run test`      | Run every test                                                                |
| `bun run build:platforms` | Build every platform, or the ones named. Needs Zig, `cargo-zigbuild` and `ARBOL_CLI_VERSION` |
| `bun run package <version>` | Write what a release publishes in `dist/`, once every platform is built |

## How it is made

No command of the API is written by hand. Cloudflare Forge and the plugin in `generation/` read the OpenAPI and
write `generated/`, and `build.rs` packs it into the binary. A new operation needs no code. If its name reads
badly, correct the rule in `generation/names.ts` (how things are called) or `generation/fields.ts` (what has an
option), or the operation in the API, and never `generated/`.

The search finds a new command by the words it is made of. When it misses something people ask for, add the question
to `src/tests/questions.txt`, and what they call the thing, in either language, to `src/cli/words.txt`.

| Folder          | Holds                                                                                        |
| --------------- | -------------------------------------------------------------------------------------------- |
| `src/cli/`      | The command line: commands, options, help, completion and search in two languages            |
| `src/commands/` | What each command does                                                                       |
| `src/api/`      | The catalog, the input and its files, requests, retries and what a refusal means             |
| `src/auth/`     | Logins of a person, an application or a key, WorkOS, profiles, and which one a command uses  |
| `src/terminal/` | Who is at the terminal, how an answer is shown, and what happens on Ctrl+C                   |
| `src/tests/`    | The CLI as a person, a script and an agent run it                                            |
| `skills/`       | The Agent Skill that `arbol setup skills` installs                                           |
| `site/`         | `cli.getarbol.com`: a page and the two installers, with no code on a server                  |

## Changes to the generator

`bun run openapi` downloads the API of today, which may be newer than the one `generated/` was written from. A workflow
takes each new one when the API is released, and commits it to `main` as `Release Arbol API …`.

1. Run `bun run openapi`, and then `bun scripts/openapi-hash.ts openapi.json`. It must print the `openapiContentSha256`
   of `generated/generation.json`. If it does not, start from the next of those commits, so that your pull request holds
   only your change.
2. Change the rule, and run `bun run generate`.
3. Read `git diff generated/`, and commit it with the rule.

## Rules it keeps

It follows Vercel's [CLI Design Guidelines](https://vercel.com/design/cli), with these exceptions:

- An action keeps the API's word, so that a capability has one name in the API, its SDKs and here: `get`, and not
  `inspect`; `lookup`, and not `search`.
- A service has the name of its product, as in the API.
- An operation whose id says its resource is that command, however deep it is: `saman.agents.versions.restore` is
  `arbol saman agents versions restore`. The others take their resource from the route.
- A command holds no other, which could not be called: `patients/import/preview` is `patients preview-import`, beside
  `patients import`.
- Every command asks for its range of time with `--since` and `--until`, whatever the API calls it: `from` and `to`, or
  `startedAt[gte]` and `startedAt[lte]`, which both count the day they name. Any other bound, and a range of numbers, is
  a field inside an object, and is named like one: `--started-at-lt`, `--message-count-gte`.
- Every command goes on with `--next`, whether the API asks for a `cursor`, a `page` or the id it starts after, and back
  with `--previous`.
- `--json` is the API's own answer, and not one wrapped under the resource's name.
- A time in a pipe is in the organization's offset, and not in UTC: whoever reads it says an hour to a patient.

And it keeps these rules:

- stdout is the answer; everything else is stderr.
- A change is sent once. A lost answer is `unknown_outcome`, never a success or a retry.
- An error of the CLI's own never repeats the value it refuses: it may be a patient's. What the API says of a refusal is
  shown whole, without credentials, and may.
- An agent with several organizations names one, and never changes the current one.
- A secret comes from a pipe or a variable, and never from an argument.
- Each reason in `src/failure.rs` is a contract. Add one; do not rename one.
- Tests type a command and read its two streams and its exit code. They use invented data.

## Changes made with AI

No AI tool is an author or a co-author here, and a person reviews every line. Before you ask for a review:

- **Review all of it yourself**: the code, the tests, the documentation, the commit messages and what the issue or the
  pull request says. Take out what you do not need.
- **Understand every line.** A reviewer may ask why any of them is there, and you answer, not the tool.
- **Commit as yourself.** An AI tool is never an author or a co-author: no `Co-authored-by`, `Assisted-by` or
  `Generated-by` line, for anyone. The Authors check refuses a pull request that has one, or a commit by a tool.
- **Say why the change matters**, in a short description of your own: who the problem affects, and what you checked.

A maintainer may close, without a review, a pull request that no person reviewed first. Someone who keeps sending them
may lose access to the project. Mark a draft you have not reviewed yet as one.

## Pull requests

- Make one change in each, and say what whoever uses the CLI notices.
- Run `bun run verify:with-tests` first. CI runs no test, so a green check does not say that they pass.
- Add a test that fails without your change.
- When a command, an option, a reason or an exit code changes, correct what `README.md` and
  `skills/arbol-cli/SKILL.md` say of it.

## Releases

A pull request changes no version. When the API changes, a workflow generates its commands and publishes the next
version, with every change of the CLI merged until then. To send one out before, a maintainer runs the Publish workflow.
Every version is `0.0.x`, and only its last number goes up, also when a command changes its name or is gone. The notes of
the release say what can break a script.

Publish builds every platform, uploads the programs and their `SHA256SUMS` to a GitHub Release, and signs where they
were built. The installers and `arbol upgrade` read that release, so there is nothing else to publish. `site/` is
deployed by Cloudflare when it changes on `main`.

The repository uses packages of npm to generate and to test, such as Cloudflare Forge. None of them is in the program,
and the CLI is not published there.
