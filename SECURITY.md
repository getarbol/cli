# Security

The Arbol CLI holds people's logins and reaches clinical data, so we treat its vulnerabilities seriously.

## Report a vulnerability

Report it privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**
([direct link](https://github.com/getarbol/cli/security/advisories/new)). Keep the details out of
public issues, pull requests and discussions.

Say which version you use (`arbol --version`), what an attacker can do, and how to reproduce it. Use invented
data: remove credentials, patients' data and private addresses from examples and logs.

A person answers for a report, as for [any other change](CONTRIBUTING.md#changes-made-with-ai). You may look for a
vulnerability with an AI tool. Before you send what it found, reproduce it yourself, make sure you can explain each step,
and say who it affects. An AI tool is never credited as the reporter or as an author of the fix, and we may close, without
an answer, a report that no person reviewed.

We will acknowledge the report, keep you informed, and credit you in the advisory if you wish. Fixes ship as a
new release of the current major version.

## In scope

- Sending a session, an application's secret or an API key anywhere but the environment it belongs to.
- Reading a stored login without the system's credential store.
- Showing a credential in an error, in `--debug`, or in a log.
- Showing a patient's data in `--debug` or in a log, or in an error beyond what the API answered to whoever ran the
  command.
- Letting an agent act in an organization that nobody named, or change the current one.
- Text from the API controlling the terminal, or passing for the CLI's own.
- Running a program other than the one intended, such as at login or while upgrading.

The API itself is out of scope here: tell us about it the same way, and we will take it from there.
