//! Stopping a command with Ctrl+C, SIGTERM or SIGHUP says only what is known: that nothing was changed, or what
//! was under way and may be done.

use std::{fs, io::Write, path::PathBuf, process::exit, sync::Mutex};

use serde_json::json;

use super::spinner;
use crate::failure::{Failure, Reason};

/// What stopping would leave unfinished.
#[derive(Clone, Copy, PartialEq)]
pub enum Doing {
    /// A change was sent, and its answer has not arrived.
    Change,
    /// A package manager is replacing this CLI.
    Upgrade,
}

static DOING: Mutex<Option<Doing>> = Mutex::new(None);
static PARTIAL: Mutex<Option<PathBuf>> = Mutex::new(None);

fn set<T>(place: &Mutex<Option<T>>, value: Option<T>) {
    if let Ok(mut place) = place.lock() {
        *place = value;
    }
}

/// Do something that stopping leaves unfinished; nothing, when it is only a question.
pub fn during<T>(doing: Option<Doing>, work: impl FnOnce() -> T) -> T {
    set(&DOING, doing);
    let done = work();
    set(&DOING, None);
    done
}

/// A file half written, which goes away if the command stops; none when it is whole.
pub fn partial(path: Option<PathBuf>) {
    set(&PARTIAL, path);
}

pub fn stopped(doing: Option<Doing>) -> Box<Failure> {
    match doing {
        None => Failure::canceled(),
        Some(Doing::Change) => Failure::new(
            Reason::Canceled,
            "Stopped waiting. Can't confirm whether the change was made. Check before you repeat it.",
        )
        .data("remote", json!("unknown")),
        Some(Doing::Upgrade) => {
            Failure::new(Reason::Canceled, "Stopped. The upgrade may be half done. Run arbol upgrade again.")
        }
    }
}

/// Say how the command ended and end it: 130 for Ctrl+C, and 128 plus its number for another signal.
fn stop(json: bool, animated: bool, code: i32) -> ! {
    if let Some(path) = PARTIAL.lock().ok().and_then(|mut partial| partial.take()) {
        let _ = fs::remove_file(path);
    }
    let failure = stopped(DOING.lock().ok().and_then(|doing| *doing));
    if animated {
        spinner::clear();
    }
    let said = if json { failure.json().to_string() } else { failure.message };
    // Nobody is left to tell when the terminal is what went away.
    let _ = writeln!(std::io::stderr(), "{said}");
    exit(code)
}

/// `on_terminal` says that a terminal shows what this writes. Without one SIGHUP is left as it was found, because
/// `nohup` had it ignored.
#[cfg(unix)]
pub fn watch(json: bool, animated: bool, on_terminal: bool) {
    use signal_hook::{
        consts::{SIGHUP, SIGINT, SIGTERM},
        iterator::Signals,
    };
    let hangup = on_terminal.then_some(SIGHUP);
    if let Ok(mut signals) = Signals::new([SIGINT, SIGTERM].into_iter().chain(hangup)) {
        std::thread::spawn(move || {
            if let Some(signal) = signals.forever().next() {
                stop(json, animated, 128 + signal);
            }
        });
    }
}

#[cfg(not(unix))]
pub fn watch(json: bool, animated: bool, _: bool) {
    let _ = ctrlc::set_handler(move || stop(json, animated, 130));
}
