# Coordinated SDK release

The CLI uses the exact SDK package built from [SDK 6.0.0](https://github.com/getarbol/project-arbol-sdk-js/commit/c02d2971994026046d7fc72bae0ab8bd8a99f57a) for the WorkOS cutover. The package includes the SDK license. Its SHA-256 is `2c5fa3fc53d442b584ae41a75235b9adf20eea31041700cca16180e2b9987296`. The contract digest in the SDK manifest must match `src/generated/generation.json`.

Generation pauses while the dependency points to a local package. Publishing requires an exact registry version. Once Gateway serves this contract and the matching SDK is available from npm, pin its release with `bun add --exact @arbol-ai/sdk@6.0.0`, remove this snapshot and its note, and run `bun run verify`. Publish the major CLI release from the verified main commit.
