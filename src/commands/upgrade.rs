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
/// it in the same place, so the `arbol` on the PATH is the one updated.
pub fn installer(
    launcher: Option<&Path>,
    version: &str,
    npm_root: impl FnOnce() -> Option<PathBuf>,
) -> Installer {
    let spec = format!("{PACKAGE}@{version}");
    let run = |program, args: &[&str], folder| Installer::Run {
        program,
        args: args.iter().map(|arg| arg.to_string()).chain([spec.clone()]).collect(),
        folder,
    };
    let path = launcher.and_then(|path| fs::canonicalize(path).ok()).unwrap_or_default();
    let parts: Vec<&str> = path.iter().filter_map(|part| part.to_str()).collect();
    let holds = |wanted: &[&str]| parts.windows(wanted.len()).any(|window| window == wanted);
    let Some(at) = parts.windows(3).rposition(|window| window == ["node_modules", "@arbol-ai", "cli"]) else {
        return Installer::Manual("This arbol was not installed from npm.".into());
    };
    let modules: PathBuf = path.iter().take(at + 1).collect();
    let owner = modules.parent().unwrap_or(&modules).to_path_buf();
    if holds(&["_npx"]) {
        return Installer::Manual(format!("npx runs a cached copy. Run npx {spec} instead."));
    }
    if holds(&[".bun", "install", "global"]) {
        return run("bun", &["add", "--global", "--ignore-scripts"], None);
    }
    if holds(&["pnpm", "global"]) {
        return run("pnpm", &["add", "--global", "--ignore-scripts"], None);
    }
    let manifest: Option<Value> =
        fs::read(owner.join("package.json")).ok().and_then(|text| serde_json::from_slice(&text).ok());
    if manifest.is_some_and(|manifest| manifest["dependencies"].get(PACKAGE).is_some()) {
        return match owner.join("bun.lock").exists() || owner.join("bun.lockb").exists() {
            true => run("bun", &["add", "--exact", "--ignore-scripts"], Some(owner)),
            false => run("npm", &["install", "--save-exact", "--ignore-scripts"], Some(owner)),
        };
    }
    match npm_root().and_then(|root| fs::canonicalize(root).ok()) {
        Some(root) if root == modules => run("npm", &["install", "--global", "--ignore-scripts"], None),
        _ => Installer::Manual("Install it the way you did before.".into()),
    }
}

/// npm, bun or pnpm. On Windows a shell looks for a bare name in the current directory first, which may be a
/// project somebody else wrote: they start by their path, and their own `.cmd` finds node without looking there.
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

fn npm_root() -> Option<PathBuf> {
    let output = program("npm").args(["root", "--global"]).stderr(Stdio::null()).output().ok()?;
    let path = String::from_utf8(output.stdout).ok()?;
    output.status.success().then(|| path.trim().into())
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
    let (name, args, folder) = match installer(launcher, &latest, npm_root) {
        Installer::Run { program, args, folder } => (program, args, folder),
        Installer::Manual(reason) => {
            let message = format!("Arbol CLI {latest} is available. {reason}");
            return Err(Failure::new(Reason::UpgradeFailed, message)
                .row("Install", format!("npm install --global {PACKAGE}")));
        }
    };
    let failed = |cause: String| {
        Failure::new(Reason::UpgradeFailed, format!("Couldn't upgrade with {name}. {cause}."))
    };
    let mut command = program(name);
    command.args(&args).stdin(Stdio::null()).stderr(if cx.json() { Stdio::null() } else { Stdio::inherit() });
    if let Some(folder) = folder {
        command.current_dir(folder);
    }
    cx.tell(&format!("Upgrading to {latest} with {name}…"));
    let output = interrupt::during(Some(Doing::Upgrade), || command.output());
    let output = output.map_err(|error| failed(error.to_string()))?;
    if !output.status.success() {
        return Err(failed(output.status.to_string()));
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
        let of = |launcher: &Path, npm_root: Option<PathBuf>| installer(Some(launcher), "6.1.0", || npm_root);
        let runs = |installer: Installer| match installer {
            Installer::Run { program, args, folder } => {
                (format!("{program} {}", args.join(" ")), folder.is_some())
            }
            Installer::Manual(reason) => (reason, false),
        };
        let spec = "@arbol-ai/cli@6.1.0";
        let global = install("lib");
        let root = Some(home.path().join("lib/node_modules"));
        assert_eq!(runs(of(&global, root)), (format!("npm install --global --ignore-scripts {spec}"), false));
        assert!(matches!(of(&global, None), Installer::Manual(_)));
        assert_eq!(
            runs(of(&install(".bun/install/global"), None)).0,
            format!("bun add --global --ignore-scripts {spec}")
        );
        assert_eq!(
            runs(of(&install("pnpm/global/5"), None)).0,
            format!("pnpm add --global --ignore-scripts {spec}")
        );
        assert!(runs(of(&install("_npx/abc"), None)).0.contains(&format!("npx {spec}")));
        let project = install("project");
        let manifest = r#"{ "dependencies": { "@arbol-ai/cli": "6.0.0" } }"#;
        fs::write(home.path().join("project/package.json"), manifest).unwrap();
        assert_eq!(
            runs(of(&project, None)),
            (format!("npm install --save-exact --ignore-scripts {spec}"), true)
        );
        fs::write(home.path().join("project/bun.lock"), "").unwrap();
        assert_eq!(runs(of(&project, None)), (format!("bun add --exact --ignore-scripts {spec}"), true));
        assert!(matches!(installer(None, "6.1.0", || None), Installer::Manual(_)));
    }
}
