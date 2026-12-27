//! The program as a process, which a signal stops while it waits for an API key on its stdin.
#![cfg(unix)]

use std::{
    fs::File,
    io::Write,
    os::unix::process::ExitStatusExt,
    process::{Child, Command, Stdio},
};

use rustix::{
    io::{FdFlags, fcntl_setfd},
    process::{Pid, Signal, kill_process},
    pty::{OpenptFlags, grantpt, openpt, ptsname, unlockpt},
};

const PROGRAM: &str = env!("CARGO_BIN_EXE_arbol");

/// Start it, and come back once it reads its stdin.
fn waiting(command: &mut Command) -> Child {
    let command = command.args(["whoami", "--api-key-stdin", "--json"]).env_clear();
    let mut child = command.env("ARBOL_CONFIG_DIR", "/nowhere").stdin(Stdio::piped()).spawn().unwrap();
    // More than a pipe holds: it all goes in only when the program takes it out.
    child.stdin.as_mut().unwrap().write_all(&[b' '; 1 << 20]).unwrap();
    child
}

fn send(child: &Child, signal: Signal) {
    kill_process(Pid::from_child(child), signal).unwrap();
}

#[test]
fn a_terminal_that_goes_away_ends_the_command_as_a_hangup() {
    let terminal = openpt(OpenptFlags::RDWR | OpenptFlags::NOCTTY).unwrap();
    // Kept from the program, or it would hold its own terminal open.
    fcntl_setfd(&terminal, FdFlags::CLOEXEC).unwrap();
    grantpt(&terminal).unwrap();
    unlockpt(&terminal).unwrap();
    let name = ptsname(&terminal, Vec::new()).unwrap().into_string().unwrap();
    let side = File::options().read(true).write(true).open(name).unwrap();
    let mut child = waiting(Command::new(PROGRAM).stdout(side.try_clone().unwrap()).stderr(side));
    // Its stdin stays open, so that only the signal can end it.
    let _stdin = child.stdin.take();
    drop(terminal);
    send(&child, Signal::HUP);
    let ended = child.wait().unwrap();
    assert_eq!((ended.code(), ended.signal()), (Some(129), None));
}

#[test]
fn nohup_outlives_the_terminal() {
    let nohup = &mut Command::new("nohup");
    let child = waiting(nohup.arg(PROGRAM).stdout(Stdio::piped()).stderr(Stdio::piped()));
    send(&child, Signal::HUP);
    // It goes on to the end of its stdin, and refuses that key.
    let ended = child.wait_with_output().unwrap();
    let said = String::from_utf8(ended.stderr).unwrap();
    assert!(said.contains("not a credential"), "{:?} {said}", ended.status);
}
