//! `arbol upgrade`: npm's latest release, installed the way this one was.

use std::{
    ffi::OsStr,
    fs,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    time::Duration,
};

use serde_json::{Value, json};

use crate::{
    api::http::Request,
    failure::{Failure, Next, Reason, Result},
    terminal::{
        context::Context,
        interrupt::{self, Doing},
    },
};

pub const PACKAGE: &str = "@arbol-ai/cli";
const LATEST: &str = "https://registry.npmjs.org/@arbol-ai/cli/latest";

type Version = (u64, u64, u64);

/// `major.minor.patch`, checked before it reaches a command line.
fn version(text: &str) -> Option<Version> {
    let parts: Vec<u64> = text.split('.').map(|part| part.parse().ok()).collect::<Option<_>>()?;
    let plain = text.chars().all(|c| c.is_ascii_digit() || c == '.');
    <[u64; 3]>::try_from(parts).ok().filter(|_| plain).map(|[major, minor, patch]| (major, minor, patch))
}

pub fn is_newer(candidate: &str, current: &str) -> bool {
    version(candidate).zip(version(current)).is_some_and(|(candidate, current)| candidate > current)
}

fn latest(cx: &Context) -> Result<String> {
    let request = Request {
        method: "GET".into(),
        url: LATEST.into(),
        headers: vec![("accept".into(), "application/json".into())],
        body: None,
        patience: Duration::from_secs(15),
        download: false,
    };
    let unavailable = |cause: String| {
        Failure::new(
            Reason::NetworkError,
            format!("Couldn't read the latest release from registry.npmjs.org. {cause}"),
        )
    };
    let response = cx.send(&request, None).map_err(|lost| unavailable(format!("{lost}.")))?;
    let status = response.status;
    let body: Option<Value> = response.bytes().ok().and_then(|bytes| serde_json::from_slice(&bytes).ok());
    let found =
        body.as_ref().and_then(|body| body["version"].as_str()).filter(|text| version(text).is_some());
    found.map(String::from).ok_or_else(|| unavailable(format!("npm answered {status}.")))
}

/// How to replace this copy with another release.
#[derive(Debug, PartialEq)]
pub enum Installer {
    Run { program: &'static str, args: Vec<String>, folder: Option<PathBuf> },
    Manual(String),
}

/// Read from where the launcher lives (`…/node_modules/@arbol-ai/cli/…`): the same package manager replaces
/// it in the same place, so the `arbol` on the PATH is the one updated. `global` says where npm or pnpm keeps
/// the copy it installed for the whole machine. npm asks the registry again (`--prefer-online`), because the
/// list of releases it remembers may be older than this one.
pub fn installer(
    launcher: Option<&Path>,
    version: &str,
    global: impl Fn(&str) -> Option<PathBuf>,
) -> Installer {
    let spec = format!("{PACKAGE}@{version}");
    let run = |program, args: &[&str], folder| Installer::Run {
        program,
        args: args.iter().map(|arg| arg.to_string()).chain([spec.clone()]).collect(),
        folder,
    };
    let by_hand = || Installer::Manual(format!("Install {spec} the way you installed this one."));
    let path = launcher.and_then(|path| fs::canonicalize(path).ok()).unwrap_or_default();
    let parts: Vec<&str> = path.iter().filter_map(|part| part.to_str()).collect();
    let holds = |wanted: &[&str]| parts.windows(wanted.len()).any(|window| window == wanted);
    let Some(at) = parts.windows(3).rposition(|window| window == ["node_modules", "@arbol-ai", "cli"]) else {
        return by_hand();
    };
    let package: PathBuf = path.iter().take(at + 3).collect();
    // In a project, pnpm links the package from `node_modules/.pnpm`.
    let linked = parts.windows(2).position(|window| window == ["node_modules", ".pnpm"]);
    let owner: PathBuf = path.iter().take(linked.unwrap_or(at)).collect();
    if holds(&["_npx"]) {
        return Installer::Manual(format!("npx runs a cached copy. Run npx {spec} instead."));
    }
    if holds(&[".bun", "install", "global"]) {
        return run("bun", &["add", "--global", "--ignore-scripts"], None);
    }
    let manifest: Option<Value> =
        fs::read(owner.join("package.json")).ok().and_then(|text| serde_json::from_slice(&text).ok());
    let asks = |kind| manifest.as_ref().is_some_and(|manifest| manifest[kind].get(PACKAGE).is_some());
    if asks("dependencies") || asks("devDependencies") {
        let has = |lock: &str| owner.join(lock).exists();
        // The root of a workspace is a project like any other here.
        let (program, args): (_, &[&str]) = if has("bun.lock") || has("bun.lockb") {
            ("bun", &["add", "--exact", "--ignore-scripts"])
        } else if has("pnpm-lock.yaml") {
            ("pnpm", &["add", "--save-exact", "--ignore-scripts", "--ignore-workspace-root-check"])
        } else if let Ok(lock) = fs::read_to_string(owner.join("yarn.lock")) {
            match lock.contains("# yarn lockfile v1") {
                true => ("yarn", &["add", "--exact", "--ignore-scripts", "--ignore-workspace-root-check"]),
                false => ("yarn", &["add", "--exact", "--mode=skip-build"]),
            }
        } else {
            ("npm", &["install", "--save-exact", "--ignore-scripts", "--prefer-online"])
        };
        return run(program, args, Some(owner));
    }
    let is_global =
        |program| global(program).and_then(|copy| fs::canonicalize(copy).ok()).as_ref() == Some(&package);
    if is_global("npm") {
        return run("npm", &["install", "--global", "--ignore-scripts", "--prefer-online"], None);
    }
    if is_global("pnpm") {
        return run("pnpm", &["add", "--global", "--ignore-scripts"], None);
    }
    by_hand()
}

/// npm, bun, pnpm or Yarn. On Windows a shell looks for a bare name in the current directory first, which may
/// be a project somebody else wrote: they start by their path, and their own `.cmd` finds node without looking
/// there.
fn program(name: &str) -> Command {
    if !cfg!(windows) {
        return Command::new(name);
    }
    let found = std::env::var_os("PATH").and_then(|path| on_path(name, &path));
    let mut command = Command::new(found.unwrap_or_else(|| name.into()));
    command.env("NoDefaultCurrentDirectoryInExePath", "1");
    command
}

/// The first `name.exe` or `name.cmd` in the absolute folders of a PATH.
fn on_path(name: &str, path: &OsStr) -> Option<PathBuf> {
    std::env::split_paths(path)
        .filter(|folder| folder.is_absolute())
        .flat_map(|folder| ["exe", "cmd"].map(|kind| folder.join(format!("{name}.{kind}"))))
        .find(|file| file.is_file())
}

/// Where npm or pnpm keeps the CLI it installed for the whole machine.
fn global(name: &str) -> Option<PathBuf> {
    let ask = |args: &[&str]| {
        let output = program(name).args(args).stderr(Stdio::null()).output().ok()?;
        output.status.success().then_some(output.stdout)
    };
    if name == "pnpm" {
        let list: Value = serde_json::from_slice(&ask(&["list", "--global", "--json", PACKAGE])?).ok()?;
        return list[0]["dependencies"][PACKAGE]["path"].as_str().map(PathBuf::from);
    }
    let root = String::from_utf8(ask(&["root", "--global"])?).ok()?;
    Some(Path::new(root.trim()).join(PACKAGE))
}

pub fn upgrade(cx: &Context, check: bool) -> Result<()> {
    let current = &cx.version;
    if current == "dev" {
        return Err(Failure::new(
            Reason::UpgradeFailed,
            "This arbol runs from source. Upgrade it with git pull.",
        ));
    }
    let latest = latest(cx)?;
    let newer = is_newer(&latest, current);
    let answer = |outcome: &str| json!({ "current": current, "latest": latest, "outcome": outcome });
    if !newer || check {
        if cx.json() {
            return cx.print_json(&answer(if newer { "available" } else { "unchanged" }));
        }
        cx.print(
            match newer {
                true => format!("Arbol CLI {latest} is available. You have {current}.\n"),
                false => format!("Arbol CLI {current} is the latest release.\n"),
            }
            .as_bytes(),
        )?;
        if newer {
            cx.guide(&Next::new("Upgrade", ["upgrade"]));
        }
        return Ok(());
    }
    let launcher = cx.variable("ARBOL_LAUNCHER").map(Path::new);
    let (name, args, folder) = match installer(launcher, &latest, global) {
        Installer::Run { program, args, folder } => (program, args, folder),
        Installer::Manual(reason) => {
            let message = format!("Arbol CLI {latest} is available. {reason}");
            return Err(Failure::new(Reason::UpgradeFailed, message));
        }
    };
    let typed = format!("{name} {}", args.join(" "));
    let failed = |cause: String| {
        Failure::new(Reason::UpgradeFailed, format!("Couldn't upgrade with {name}. {cause}."))
            .row("Command", &typed)
            .data("command", json!(typed))
    };
    let mut command = program(name);
    command.args(&args).stdin(Stdio::null()).stderr(if cx.json() {
        Stdio::piped()
    } else {
        Stdio::inherit()
    });
    if let Some(folder) = folder {
        command.current_dir(folder);
    }
    cx.tell(&format!("Upgrading to {latest} with {name}…"));
    let output = interrupt::during(Some(Doing::Upgrade), || command.output());
    let output = output.map_err(|error| failed(error.to_string()))?;
    if !output.status.success() {
        // npm explains on stderr, which a terminal has seen already; pnpm and Yarn 4 on stdout.
        let said =
            [output.stderr, output.stdout].map(|text| String::from_utf8_lossy(&text).trim().to_string());
        let said = said.join("\n").trim().to_string();
        if !said.is_empty() {
            cx.tell(&said);
        }
        return Err(failed(format!("It ended with {}", output.status)).data("output", json!(said)));
    }
    if cx.json() {
        return cx.print_json(&answer("upgraded"));
    }
    cx.done("Upgraded", &latest);
    cx.row("Previous", current);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versions_compare_as_numbers() {
        assert!(is_newer("6.10.0", "6.9.3") && is_newer("7.0.0", "6.99.99"));
        assert!(!is_newer("6.1.0", "6.1.0") && !is_newer("6.1.0", "6.2.0"));
        assert!(!is_newer("6.1.0; rm -rf /", "1.0.0") && !is_newer("7.0.0-rc.1", "6.0.0"));
    }

    #[test]
    fn a_program_of_windows_comes_only_from_the_absolute_folders_of_the_path() {
        let here = tempfile::tempdir_in(".").unwrap();
        let folder = std::path::absolute(here.path()).unwrap();
        fs::write(folder.join("npm.cmd"), "").unwrap();
        let relative = Path::new(folder.file_name().unwrap());
        assert!(relative.join("npm.cmd").is_file());
        assert_eq!(on_path("npm", relative.as_os_str()), None);
        let path = std::env::join_paths([relative, &folder]).unwrap();
        assert_eq!(on_path("npm", &path), Some(folder.join("npm.cmd")));
        assert_eq!(on_path("bun", &path), None);
    }

    #[test]
    fn the_same_package_manager_updates_it_in_the_same_place() {
        let home = tempfile::tempdir().unwrap();
        let install = |folder: &str| {
            let bin = home.path().join(folder).join("node_modules/@arbol-ai/cli/bin");
            fs::create_dir_all(&bin).unwrap();
            fs::write(bin.join("arbol.cjs"), "").unwrap();
            bin.join("arbol.cjs")
        };
        let of = |launcher: &Path, copy: Option<(&str, PathBuf)>| {
            installer(Some(launcher), "6.1.0", |name| {
                copy.clone().filter(|(owner, _)| *owner == name).map(|(_, copy)| copy)
            })
        };
        let runs = |installer: Installer| match installer {
            Installer::Run { program, args, folder } => {
                (format!("{program} {}", args.join(" ")), folder.is_some())
            }
            Installer::Manual(reason) => (reason, false),
        };
        let spec = "@arbol-ai/cli@6.1.0";
        let global = install("lib");
        let copy = home.path().join("lib/node_modules/@arbol-ai/cli");
        assert_eq!(
            runs(of(&global, Some(("npm", copy)))),
            (format!("npm install --global --ignore-scripts --prefer-online {spec}"), false)
        );
        let by_hand = Installer::Manual(format!("Install {spec} the way you installed this one."));
        assert_eq!(of(&global, None), by_hand);
        assert_eq!(installer(None, "6.1.0", |_| None), by_hand);
        assert_eq!(
            runs(of(&install(".bun/install/global"), None)).0,
            format!("bun add --global --ignore-scripts {spec}")
        );
        let stored = install("pnpm/store/v11/links/@arbol-ai/cli/6.0.0/0a1b");
        let copy = stored.ancestors().nth(2).unwrap().to_path_buf();
        assert_eq!(
            runs(of(&stored, Some(("pnpm", copy)))).0,
            format!("pnpm add --global --ignore-scripts {spec}")
        );
        assert!(runs(of(&install("_npx/abc"), None)).0.contains(&format!("npx {spec}")));

        let project = install("project");
        let linked = install("project/node_modules/.pnpm/@arbol-ai+cli@6.0.0");
        let write = |name: &str, text: &str| fs::write(home.path().join("project").join(name), text).unwrap();
        for kind in ["dependencies", "devDependencies"] {
            write("package.json", &json!({ kind: { PACKAGE: "6.0.0" } }).to_string());
            for (lock, text, launcher, command) in [
                (
                    "package-lock.json",
                    "",
                    &project,
                    "npm install --save-exact --ignore-scripts --prefer-online",
                ),
                ("bun.lock", "", &project, "bun add --exact --ignore-scripts"),
                (
                    "pnpm-lock.yaml",
                    "",
                    &linked,
                    "pnpm add --save-exact --ignore-scripts --ignore-workspace-root-check",
                ),
                (
                    "yarn.lock",
                    "# yarn lockfile v1",
                    &project,
                    "yarn add --exact --ignore-scripts --ignore-workspace-root-check",
                ),
                ("yarn.lock", "__metadata:", &project, "yarn add --exact --mode=skip-build"),
            ] {
                write(lock, text);
                assert_eq!(runs(of(launcher, None)), (format!("{command} {spec}"), true), "{kind}, {lock}");
                fs::remove_file(home.path().join("project").join(lock)).unwrap();
            }
        }
    }
}
