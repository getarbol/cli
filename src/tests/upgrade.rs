//! `arbol upgrade`, from a GitHub of its own.

use std::fs;

use flate2::{Compression, write::GzEncoder};
use sha2::{Digest, Sha256};

use super::*;

const RELEASES: &str = "https://github.com/getarbol/cli/releases";
const FILES: &str = "https://release-assets.githubusercontent.com";

fn packed(program: &[u8]) -> Vec<u8> {
    let mut archive = tar::Builder::new(GzEncoder::new(Vec::new(), Compression::fast()));
    for (name, bytes) in [("LICENSE", b"Apache".as_slice()), (NAME, program)] {
        let mut header = tar::Header::new_gnu();
        header.set_size(bytes.len() as u64);
        header.set_mode(0o755);
        archive.append_data(&mut header, name, bytes).unwrap();
    }
    archive.into_inner().unwrap().finish().unwrap()
}

const NAME: &str = if cfg!(windows) { "arbol.exe" } else { "arbol" };

/// GitHub with one release, 6.2.0. `listed` is the archive its SHA256SUMS speaks of.
fn github(served: Vec<u8>, listed: &[u8]) -> impl FnMut(&Sent) -> Answer + 'static {
    let sum: String = Sha256::digest(listed).iter().map(|byte| format!("{byte:02x}")).collect();
    move |sent| {
        let to = |url: String| answer(302, &[("location", &url)], "");
        if sent.url == format!("{RELEASES}/latest") {
            return to(format!("{RELEASES}/tag/v6.2.0"));
        }
        if let Some(file) = sent.url.strip_prefix(&format!("{RELEASES}/download/v6.2.0/")) {
            return to(format!("{FILES}/{file}"));
        }
        match sent.url.strip_prefix(&format!("{FILES}/")) {
            Some("SHA256SUMS") => {
                let names = ["darwin-arm64", "darwin-x64", "linux-arm64", "linux-x64", "windows-x64"];
                answer(200, &[], names.map(|name| format!("{sum}  arbol-{name}.tar.gz\n")).concat())
            }
            Some(_) => answer(200, &[], served.clone()),
            None => panic!("unexpected request to {}", sent.url),
        }
    }
}

fn installed(answers: impl FnMut(&Sent) -> Answer + 'static) -> (Machine, PathBuf) {
    let machine = Machine::with(answers);
    machine.version.set("6.1.0");
    let program = machine.home.path().join("bin/arbol");
    fs::create_dir(program.parent().unwrap()).unwrap();
    fs::write(&program, "old").unwrap();
    (machine, program)
}

#[test]
fn an_upgrade_replaces_the_program_with_the_latest_release() {
    let archive = packed(b"new");
    let (machine, program) = installed(github(archive.clone(), &archive));
    assert_eq!(machine.run("upgrade --check --json").json()["outcome"], "available");
    assert_eq!(fs::read(&program).unwrap(), b"old");
    let done = machine.run("upgrade --json").json();
    assert_eq!(done, json!({ "current": "6.1.0", "latest": "6.2.0", "outcome": "upgraded" }));
    assert_eq!(fs::read(&program).unwrap(), b"new");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(fs::metadata(&program).unwrap().permissions().mode() & 0o777, 0o755);
        assert_eq!(fs::read_dir(program.parent().unwrap()).unwrap().count(), 1);
    }
    // No request says who upgrades.
    assert!(machine.sent().iter().all(|sent| sent.headers.is_empty() && sent.body.is_empty()));
    machine.version.set("6.2.0");
    assert_eq!(machine.run("upgrade --json").json()["outcome"], "unchanged");
}

#[test]
fn an_archive_the_release_does_not_list_changes_nothing() {
    let (machine, program) = installed(github(packed(b"other"), &packed(b"new")));
    let refused = machine.run("upgrade --json").failure();
    assert_eq!(refused["reason"], "upgrade_failed");
    assert!(refused["message"].as_str().unwrap().contains("Nothing changed"), "{refused}");
    assert_eq!(fs::read(&program).unwrap(), b"old");
}

#[test]
fn an_archive_that_cannot_be_read_says_why() {
    let broken = packed(b"new")[..40].to_vec();
    let (machine, program) = installed(github(broken.clone(), &broken));
    let refused = machine.run("upgrade --json").failure();
    assert!(refused["message"].as_str().unwrap().contains("cannot be read: "), "{refused}");
    assert_eq!(fs::read(&program).unwrap(), b"old");
}

#[test]
fn an_upgrade_never_leaves_github() {
    for away in ["https://github.com.example.com/x", "http://github.com/x", "https://example.com/v6.2.0"] {
        let (machine, _) = installed(move |_| answer(302, &[("location", away)], ""));
        assert_eq!(machine.run("upgrade --json").reason(), "network_error", "{away}");
        assert_eq!(machine.sent().len(), 1);
    }
}
