//! `arbol upgrade`: the latest release on GitHub, installed the way this one was.

use std::{
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    time::Duration,
};

use flate2::read::GzDecoder;
use serde_json::json;
use sha2::{Digest, Sha256};
use url::Url;

use crate::{
    api::http::{Request, Response},
    failure::{Failure, Next, Reason, Result},
    terminal::{
        context::Context,
        interrupt::{self, Doing},
    },
};

const RELEASES: &str = "https://github.com/getarbol/project-arbol-cli/releases";
const FORMULA: &str = "getarbol/tap/arbol";
const INSTALL: &str = "https://cli.getarbol.com";
/// More than GitHub needs to reach a release's file, also after the repository changes its name.
const REDIRECTS: usize = 5;

type Version = (u64, u64, u64);

/// `major.minor.patch`, checked before it reaches an address.
fn version(text: &str) -> Option<Version> {
    let parts: Vec<u64> = text.split('.').map(|part| part.parse().ok()).collect::<Option<_>>()?;
    let plain = text.chars().all(|c| c.is_ascii_digit() || c == '.');
    <[u64; 3]>::try_from(parts).ok().filter(|_| plain).map(|[major, minor, patch]| (major, minor, patch))
}

pub fn is_newer(candidate: &str, current: &str) -> bool {
    version(candidate).zip(version(current)).is_some_and(|(candidate, current)| candidate > current)
}

/// The release's file for this machine, as scripts/package.ts names it. Windows on ARM runs the x64 program.
fn archive() -> String {
    let os = match std::env::consts::OS {
        "macos" => "darwin",
        os => os,
    };
    let cpu = if cfg!(target_arch = "aarch64") && !cfg!(windows) { "arm64" } else { "x64" };
    format!("arbol-{os}-{cpu}.tar.gz")
}

fn unavailable(what: &str, cause: impl std::fmt::Display) -> Box<Failure> {
    Failure::new(Reason::NetworkError, format!("Couldn't read {what} from GitHub. {cause}."))
}

/// GitHub's own hosts, where it keeps a release's files.
fn is_github(url: &Url) -> bool {
    let host = url.host_str().unwrap_or_default();
    url.scheme() == "https" && (host == "github.com" || host.ends_with(".githubusercontent.com"))
}

/// What an address of GitHub answers, and that address, following it wherever GitHub keeps it. It stops before
/// going to one that `enough` accepts.
fn get(
    cx: &Context,
    what: &str,
    url: &str,
    enough: impl Fn(&Url) -> bool,
) -> Result<(Url, Option<Response>)> {
    let mut url = Url::parse(url).expect("an address of ours");
    for _ in 0..REDIRECTS {
        let request = Request {
            method: "GET".into(),
            url: url.to_string(),
            headers: vec![],
            body: None,
            patience: Duration::from_secs(30),
            download: true,
        };
        let response = cx.send(&request, None).map_err(|lost| unavailable(what, lost))?;
        if response.ok() {
            return Ok((url, Some(response)));
        }
        let next = response.header("location").filter(|_| (300..400).contains(&response.status));
        let next = next.and_then(|next| url.join(next).ok()).filter(is_github);
        url = next.ok_or_else(|| unavailable(what, format!("It answered {}", response.status)))?;
        if enough(&url) {
            return Ok((url, None));
        }
    }
    Err(unavailable(what, "It redirects too many times"))
}

/// The latest version: `…/releases/latest` leads to `…/releases/tag/v<version>`.
fn latest(cx: &Context) -> Result<String> {
    let what = "the latest release";
    let tag = |url: &Url| {
        let tag = url.path().rsplit_once("/releases/tag/v")?.1;
        version(tag).map(|_| tag.to_string())
    };
    let (url, _) = get(cx, what, &format!("{RELEASES}/latest"), |url| tag(url).is_some())?;
    tag(&url).ok_or_else(|| unavailable(what, "It names no version"))
}

fn download(cx: &Context, version: &str, file: &str) -> Result<Vec<u8>> {
    let (_, response) = get(cx, file, &format!("{RELEASES}/download/v{version}/{file}"), |_| false)?;
    let bytes = response.expect("an answer").bytes();
    bytes.map_err(|error| unavailable(file, error))
}

/// The program of a release for this machine, once its archive is the one the release lists.
fn program(cx: &Context, version: &str) -> Result<Vec<u8>> {
    let failed = |cause: &str| {
        Failure::new(
            Reason::UpgradeFailed,
            format!("Couldn't upgrade to {version}. {cause} Nothing changed."),
        )
    };
    let file = archive();
    let sums = String::from_utf8_lossy(&download(cx, version, "SHA256SUMS")?).into_owned();
    let listed = sums.lines().find_map(|line| line.split_once("  ").filter(|(_, name)| *name == file));
    let (wanted, _) = listed.ok_or_else(|| failed(&format!("It has no {file}.")))?;
    let bytes = download(cx, version, &file)?;
    let sum: String = Sha256::digest(&bytes).iter().map(|byte| format!("{byte:02x}")).collect();
    if sum != wanted {
        return Err(failed(&format!("{file} is not the file the release lists in SHA256SUMS.")));
    }
    let name = if cfg!(windows) { "arbol.exe" } else { "arbol" };
    let mut archive = tar::Archive::new(GzDecoder::new(bytes.as_slice()));
    let mut found = Vec::new();
    for mut entry in archive.entries().into_iter().flatten().flatten() {
        if entry.path().is_ok_and(|path| path == Path::new(name)) && entry.read_to_end(&mut found).is_ok() {
            return Ok(found);
        }
    }
    Err(failed(&format!("{file} holds no program.")))
}

/// Put a program in the place of this one, which goes on running from the old file. It is whole before it gets the
/// name, so stopping leaves one or the other.
fn replace(path: &Path, program: &[u8]) -> std::io::Result<()> {
    let beside = |name: &str| path.with_file_name(name);
    let new = beside(".arbol-new");
    interrupt::partial(Some(new.clone()));
    let written = fs::File::create(&new).and_then(|mut file| {
        file.write_all(program)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            file.set_permissions(fs::Permissions::from_mode(0o755))?;
        }
        file.sync_all()
    });
    let replaced = written.and_then(|()| {
        if !cfg!(windows) {
            return fs::rename(&new, path);
        }
        // Windows renames a program that runs, and neither replaces nor deletes it: the next upgrade does.
        let old = beside(".arbol-old.exe");
        let _ = fs::remove_file(&old);
        fs::rename(path, &old)?;
        fs::rename(&new, path).inspect_err(|_| {
            let _ = fs::rename(&old, path);
        })
    });
    if replaced.is_err() {
        let _ = fs::remove_file(&new);
    }
    interrupt::partial(None);
    replaced
}

/// The `brew` that installed this copy, which lives in its Cellar.
fn brew(program: &Path) -> Option<PathBuf> {
    let cellar = program.ancestors().find(|folder| folder.ends_with("Cellar"))?;
    Some(cellar.parent()?.join("bin/brew"))
}

fn with_brew(cx: &Context, brew: &Path) -> Result<()> {
    let typed = format!("brew upgrade {FORMULA}");
    let failed = |cause: String| {
        Failure::new(Reason::UpgradeFailed, format!("Couldn't upgrade with Homebrew. {cause}."))
            .row("Command", &typed)
            .data("command", json!(typed))
    };
    let mut command = Command::new(brew);
    command.args(["upgrade", FORMULA]).stdin(Stdio::null());
    command.stderr(if cx.json() { Stdio::piped() } else { Stdio::inherit() });
    let output = interrupt::during(Some(Doing::Upgrade), || command.output());
    let output = output.map_err(|error| failed(error.to_string()))?;
    if output.status.success() {
        return Ok(());
    }
    let said = String::from_utf8_lossy(&output.stderr).trim().to_string();
    if !said.is_empty() {
        cx.tell(&said);
    }
    Err(failed(format!("It ended with {}", output.status)).data("output", json!(said)))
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
    // The file itself, and not a link to it.
    let path = fs::canonicalize(&cx.program).unwrap_or_else(|_| cx.program.clone());
    match brew(&path) {
        Some(brew) => {
            cx.tell(&format!("Upgrading to {latest} with Homebrew…"));
            with_brew(cx, &brew)?;
        }
        None => {
            cx.tell(&format!("Upgrading to {latest}…"));
            let program = program(cx, &latest)?;
            replace(&path, &program).map_err(|error| {
                let message = format!("Couldn't replace {}: {error}.", path.display());
                Failure::new(Reason::UpgradeFailed, message)
                    .row("Fix", format!("Install it again, in a folder of yours: {INSTALL}"))
            })?;
        }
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
    fn homebrew_upgrades_what_it_installed() {
        for (program, wanted) in [
            ("/opt/homebrew/Cellar/arbol/6.1.0/bin/arbol", Some("/opt/homebrew/bin/brew")),
            (
                "/home/linuxbrew/.linuxbrew/Cellar/arbol/6.1.0/bin/arbol",
                Some("/home/linuxbrew/.linuxbrew/bin/brew"),
            ),
            ("/home/ana/.local/bin/arbol", None),
        ] {
            assert_eq!(brew(Path::new(program)).as_deref(), wanted.map(Path::new));
        }
    }
}
