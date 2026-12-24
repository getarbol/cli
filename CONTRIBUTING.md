# Contributing

You need [Rust](https://rustup.rs), whose version `rust-toolchain.toml` sets, and [Bun](https://bun.sh).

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
| `bun run package`   | Write the npm packages in `dist/npm`                                          |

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

## Rules it keeps

It follows Vercel's [CLI Design Guidelines](https://vercel.com/design/cli), with these exceptions:

- An action keeps the API's word, so that a capability has one name in the API, its SDKs and here: `get`, and not
  `inspect`; `lookup`, and not `search`.
- `--json` is the API's own answer, and not one wrapped under the resource's name.
- A time in a pipe is in the organization's offset, and not in UTC: whoever reads it says an hour to a patient.

And it keeps these rules:

- stdout is the answer; everything else is stderr.
- A change is sent once. A lost answer is `unknown_outcome`, never a success or a retry.
- An error never repeats the value it refuses: it may be a patient's.
- An agent with several organizations names one, and never changes the current one.
- A secret comes from a pipe or a variable, and never from an argument.
- Each reason in `src/failure.rs` is a contract. Add one; do not rename one.
- Tests type a command and read its two streams and its exit code. They use invented data.
