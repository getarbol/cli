//! Something that turns while a person waits, and leaves no trace.

use std::{
    io::Write,
    sync::mpsc::{self, RecvTimeoutError, Sender},
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

const FRAMES: [char; 10] = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

pub struct Spinner {
    stop: Option<Sender<()>>,
    turning: Option<JoinHandle<()>>,
}

pub fn start(what: String) -> Spinner {
    let (stop, stopped) = mpsc::channel::<()>();
    let turning = thread::spawn(move || {
        let started = Instant::now();
        let mut shown = false;
        for frame in FRAMES.iter().cycle() {
            // What is answered at once shows nothing.
            let wait = Duration::from_millis(if shown { 80 } else { 150 });
            if stopped.recv_timeout(wait) != Err(RecvTimeoutError::Timeout) {
                break;
            }
            shown = true;
            let seconds = started.elapsed().as_secs();
            let elapsed = if seconds < 5 { String::new() } else { format!(" {seconds}s") };
            say(&format!("\r  {frame} {what}{elapsed}"));
        }
        if shown {
            clear();
        }
    });
    Spinner { stop: Some(stop), turning: Some(turning) }
}

/// Take back the line it turned on.
pub fn clear() {
    say("\r\u{1b}[K");
}

/// Write on the terminal, which may be gone.
fn say(text: &str) {
    let mut err = std::io::stderr();
    let _ = err.write_all(text.as_bytes()).and_then(|()| err.flush());
}

impl Drop for Spinner {
    fn drop(&mut self) {
        self.stop.take();
        let _ = self.turning.take().map(JoinHandle::join);
    }
}
