//! `arbol help search`: a command by what it does, in English or in Spanish.
//!
//! A question is its ideas: each of its words, with what the catalog calls it (`words.txt`). An idea counts by how few
//! commands have it, so `fusionar` decides before `paciente` does. A command has it by where it says it: in its name
//! before its description.

use std::{
    cmp::Reverse,
    collections::{BTreeMap, HashSet},
};

use serde_json::json;

use super::{
    Expand, command,
    help::{every_path, summary},
    split,
};
use crate::{
    api::catalog::{self, Effect},
    failure::{Failure, Next, Reason, Result},
    terminal::{
        context::Context,
        output::{singular, unaccented},
    },
};

const FOUND: usize = 10;

// How much a word counts by where a command says it.
const DOES: f64 = 1.12;
const NAMED: f64 = 1.0;
const TITLE: f64 = 0.75;
const FIRST_SENTENCE: f64 = 0.6;
const OPERATION: f64 = 0.4;
const OPTION: f64 = 0.3;
const CHOICE: f64 = 0.1;
const ELSEWHERE: f64 = 0.05;
/// It says a longer word: `cancellation` for `cancel`.
const LONGER: f64 = 0.7;
/// What a word may mean counts less the further down it is.
const MEANINGS: [f64; 5] = [1.0, 0.92, 0.84, 0.76, 0.7];
/// A word of several that are one thing: `espera` of `lista de espera`.
const INSIDE: f64 = 0.4;
/// An insurer's or another system's command, when nobody named it.
const FOREIGN: f64 = 0.75;
/// One that changes something, when nobody asked for a change.
const UNCALLED_FOR: f64 = 0.94;
/// What each word of its name that nobody asked for takes away.
const UNASKED: f64 = 0.16;
/// What a command with every idea of the question adds.
const WHOLE: f64 = 0.5;

const WORDS: &str = include_str!("words.txt");

/// Words that say nothing of a command, in either language.
const EMPTY: &str = "a ahora ai al algo algun alguna alguien all am an and are aqui as at ayer ayuda be been but by \
    can como con cual cuales cuando dar da dame de del desde did do does don done donde dos e el ella ellos en entre \
    era es esa ese eso esta estan estar estas este esto estos for from fue give ha haber habia hace hacer haga han \
    has hasta have hay he help her here him his hoy how i ia if in into is it its la las le les lo los manana mas me \
    mi mis much muy my necesita necesito need no nos now o of on one or os otra otro our out para pero please podria \
    por favor puede puedo que queda quedo quiero quien se sea ser she si sido sin sobre solo son su sus tal te \
    tenemos tener tengo that the their them then there they tiene tienen this to toda todas todo todos today tomorrow \
    tu un una uno unos unas up us usted want was we were what when where which who why will with would y ya yo you \
    your";

/// What people call something, one or several words, and what the catalog calls it.
struct Called {
    words: Vec<&'static str>,
    means: Vec<String>,
    /// It asks for a change.
    changes: bool,
}

fn called() -> Vec<Called> {
    let mut found = Vec::new();
    let mut changes = false;
    for line in WORDS.lines() {
        if let Some(section) = line.strip_prefix("# ") {
            changes = section == "To change";
        } else if let Some((names, means)) = line.split_once('=') {
            found.extend(names.split(',').map(|name| Called {
                words: name.split_whitespace().collect(),
                means: means.split_whitespace().map(singular).collect(),
                changes,
            }));
        }
    }
    found
}

/// Whether somebody's word is this one, one or many of it, or of its family when it ends in a dash.
fn is(name: &str, word: &str) -> bool {
    match name.strip_suffix('-') {
        Some(start) => word.starts_with(start),
        None => {
            word.strip_prefix(name).is_some_and(|ending| ["", "s", "es"].contains(&ending))
                || name.strip_suffix('z').is_some_and(|start| word.strip_prefix(start) == Some("ces"))
        }
    }
}

/// Lowercase words without accents; a name such as `lookupPatient` is its words.
fn folded(text: &str) -> Vec<String> {
    let mut spaced = String::with_capacity(text.len() + 8);
    let mut before = ' ';
    for c in text.chars() {
        if c.is_uppercase() && before.is_lowercase() {
            spaced.push(' ');
        }
        spaced.push(c);
        before = c;
    }
    let text: String = spaced.to_lowercase().chars().map(unaccented).collect();
    text.split(|c: char| !c.is_alphanumeric()).filter(|word| !word.is_empty()).map(String::from).collect()
}

/// A command, and how much each word it says counts.
pub struct Said {
    pub path: String,
    summary: String,
    /// Its name in the API: `agenda.listAppointments`.
    operation: Option<String>,
    words: BTreeMap<String, f64>,
    /// Of several that say the same, looking comes before changing, and deleting last.
    turn: u8,
}

impl Said {
    fn new(path: String, summary: String) -> Self {
        let texts = catalog::texts(&path);
        let mut words = BTreeMap::new();
        let mut say = |text: &str, counts: f64| {
            for word in folded(text) {
                let known = words.entry(singular(&word)).or_insert(counts);
                *known = known.max(counts);
            }
        };
        if let Some(texts) = &texts {
            let (first, rest) = texts.description.split_once(". ").unwrap_or((&texts.description, ""));
            say(rest, ELSEWHERE);
            for field in &texts.fields {
                say(&field.flag, OPTION);
                let choices = field.choices.iter().flatten().filter_map(|choice| choice.as_str());
                choices.for_each(|choice| say(choice, CHOICE));
            }
            say(first, FIRST_SENTENCE);
            say(&texts.operation, OPERATION);
        }
        say(&summary, TITLE);
        say(&path, NAMED);
        say(path.rsplit(' ').next().unwrap_or_default(), DOES);
        let turn = match (path.rsplit(' ').next(), &texts) {
            (Some("list"), _) => 0,
            (_, Some(texts)) if texts.question => 1,
            (_, Some(texts)) if texts.effect == Effect::Delete => 3,
            _ => 2,
        };
        Self { path, summary, operation: texts.map(|texts| texts.operation), words, turn }
    }

    fn says(&self, word: &str) -> f64 {
        let longer = || {
            let from = self.words.range(word.to_string()..).take_while(|(said, _)| said.starts_with(word));
            from.map(|(_, counts)| counts * LONGER).fold(0.0, f64::max)
        };
        match self.words.get(word) {
            Some(counts) => *counts,
            None if word.len() >= 4 => longer(),
            None => 0.0,
        }
    }

    /// How much it has of an idea: the best of what the idea may mean.
    fn has(&self, idea: &Idea) -> f64 {
        let meanings = idea.words.iter().zip(MEANINGS.iter().chain(std::iter::repeat(&MEANINGS[4])));
        meanings.map(|(word, counts)| self.says(word) * counts).fold(0.0, f64::max)
    }

    /// The insurer or the system it asks, when it is one's. `integrations list` is of none.
    fn provider(&self) -> Option<&str> {
        self.path.strip_prefix("integrations ")?.split_once(' ').map(|(provider, _)| provider)
    }
}

/// Something a question asks for: a word, then what it may mean.
struct Idea {
    counts: f64,
    words: Vec<String>,
}

struct Question {
    ideas: Vec<Idea>,
    changes: bool,
}

/// A question's ideas. Several words that are one thing are an idea of their own, and count less by themselves.
fn understood(question: &str, commands: &[Said]) -> Question {
    let called = called();
    let empty: HashSet<&str> = EMPTY.split(' ').collect();
    let mut words = folded(&question.to_lowercase());
    let known: HashSet<&str> = commands
        .iter()
        .flat_map(|said| said.words.iter().filter(|(_, counts)| **counts >= FIRST_SENTENCE))
        .map(|(word, _)| word.as_str())
        .collect();
    for word in words.iter_mut().filter(|word| !empty.contains(word.as_str())) {
        if let Some(meant) = misspelled(word, &called, &known) {
            *word = meant;
        }
    }
    let mut ideas = Vec::new();
    let mut changes = false;
    let mut inside = 0;
    for at in 0..words.len() {
        let rest = &words[at..];
        let fits = |called: &&Called| {
            called.words.len() <= rest.len()
                && called.words.iter().zip(rest).all(|(name, word)| is(name, word))
        };
        let fitting: Vec<&Called> = called.iter().filter(fits).collect();
        changes |= fitting.iter().any(|called| called.changes);
        let longest = fitting.iter().map(|called| called.words.len()).max().unwrap_or(0);
        if longest > 1 {
            let whole = fitting.iter().filter(|called| called.words.len() == longest);
            ideas.push(Idea {
                counts: 1.0,
                words: unique(whole.flat_map(|called| &called.means).map(String::as_str)),
            });
            inside = inside.max(at + longest);
        }
        let single: Vec<&&Called> = fitting.iter().filter(|called| called.words.len() == 1).collect();
        if single.is_empty() && (empty.contains(rest[0].as_str()) || rest[0].len() < 2) {
            continue;
        }
        // The word itself before its family, and the closest family.
        let start = |called: &&&Called| called.words[0].strip_suffix('-').map(str::len);
        let closest = single.iter().filter_map(start).max();
        let own = single.iter().filter(|called| start(called).is_none());
        let family = single.iter().filter(|called| start(called).is_some() && start(called) == closest);
        let word = singular(&rest[0]);
        let means = own.chain(family).flat_map(|called| &called.means).map(String::as_str);
        ideas.push(Idea {
            counts: if at < inside { INSIDE } else { 1.0 },
            words: unique(std::iter::once(word.as_str()).chain(means)),
        });
    }
    Question { ideas, changes }
}

fn unique<'a>(words: impl Iterator<Item = &'a str>) -> Vec<String> {
    let mut seen = HashSet::new();
    words.filter(|word| seen.insert(*word)).map(String::from).collect()
}

/// What a word nobody knows was meant to be: the known one it is nearest to.
fn misspelled(word: &str, called: &[Called], known: &HashSet<&str>) -> Option<String> {
    let plain = singular(word);
    let names = || called.iter().flat_map(|called| called.words.iter().copied());
    if word.len() < 6
        || names().any(|name| is(name, word))
        || known.iter().any(|known| known.starts_with(plain.as_str()))
    {
        return None;
    }
    let mistakes = if word.len() < 9 { 1 } else { 2 };
    let distance = |name: &str| match name.strip_suffix('-') {
        // A family is as near as the start of the word, with one mistake at most.
        Some(start) => {
            let starts = [start.len() - 1, start.len(), start.len() + 1];
            let starts = starts.into_iter().filter_map(|end| word.get(..end));
            let nearest = starts.map(|word| strsim::osa_distance(word, start)).min();
            nearest.filter(|distance| *distance <= 1).unwrap_or(usize::MAX)
        }
        None => strsim::osa_distance(word, name),
    };
    // A short word is near everything, and nobody mistakes the first letter.
    let likely =
        |name: &&str| name.trim_end_matches('-').len() >= 6 && name.chars().next() == word.chars().next();
    let nearest =
        names().chain(known.iter().copied()).filter(likely).map(|name| (distance(name), name)).min()?;
    (nearest.0 <= mistakes).then(|| nearest.1.trim_end_matches('-').into())
}

/// Every command, with what it says.
pub fn every() -> Vec<Said> {
    let root = command(Expand::One(None));
    let said = |path: String| {
        let find = |command, word| clap::Command::find_subcommand(command, word).expect("a known command");
        let summary = summary(&path, split(&path).into_iter().fold(&root, find));
        Said::new(path, summary)
    };
    every_path().into_iter().map(said).collect()
}

/// The commands that answer a question, the likeliest first; none when it says nothing to look for.
pub fn ranked<'a>(question: &str, commands: &'a [Said]) -> Option<Vec<&'a Said>> {
    // Whoever knows its name in the API asks for that one.
    let named = |said: &&Said| said.operation.as_deref().is_some_and(|name| name == question.trim());
    let exact = commands.iter().find(named);
    let Question { ideas, changes } = understood(question, commands);
    if ideas.is_empty() {
        return None;
    }
    let asked = |word: &str| {
        let asks = |name: &String| name == word || (name.len() >= 4 && word.starts_with(name.as_str()));
        ideas.iter().any(|idea| idea.words.iter().any(asks))
    };
    let all: f64 = ideas.iter().map(|idea| idea.counts).sum();
    // What each command has of the question, by how rare that is, and how much of it.
    let mut points = vec![(0.0, 0.0); commands.len()];
    for idea in &ideas {
        let has: Vec<f64> = commands.iter().map(|said| said.has(idea)).collect();
        let rarity = (1.0 + commands.len() as f64 / (0.5 + has.iter().sum::<f64>())).ln();
        for ((points, whole), has) in points.iter_mut().zip(has) {
            *points += has * rarity * idea.counts;
            *whole += has.min(1.0) * idea.counts / all;
        }
    }
    let place = |(said, (points, whole)): (&'a Said, (f64, f64))| {
        let said_of = |text: &str| folded(text).into_iter().map(|word| singular(&word)).collect::<Vec<_>>();
        let is_foreign = said.provider().is_some_and(|name| !said_of(name).iter().any(|word| asked(word)));
        let words = split(&said.path);
        let inner = said_of(&words.get(1..words.len() - 1).unwrap_or_default().join(" "));
        let unasked = inner.iter().filter(|word| !asked(word)).count();
        let looks = said.turn < 2;
        let points = points
            * (1.0 + WHOLE * whole)
            * (1.0 - UNASKED * unasked as f64)
            * if is_foreign { FOREIGN } else { 1.0 }
            * if looks || changes { 1.0 } else { UNCALLED_FOR };
        // Of two that answer as well, the one that looks, unless the question asks for a change.
        (Reverse((points * 1e6) as u64), looks == changes, said.turn, said.path.len(), &said.path, said)
    };
    let found = commands.iter().zip(points).filter(|(_, (points, _))| *points > 0.0);
    let mut found: Vec<_> = found.map(place).collect();
    found.sort_unstable_by(|one, other| {
        (one.0, one.1, one.2, one.3, one.4).cmp(&(other.0, other.1, other.2, other.3, other.4))
    });
    let found = found.into_iter().map(|(.., said)| said);
    let rest = found.filter(|said| exact.is_none_or(|exact| exact.path != said.path));
    Some(exact.into_iter().chain(rest).take(FOUND).collect())
}

pub fn search(cx: &Context, question: &str) -> Result<()> {
    let commands = every();
    let Some(found) = ranked(question, &commands) else {
        return Err(Failure::new(Reason::MissingInput, "Say what to look for.")
            .needs_action()
            .next(Next::new("Search", ["help", "search", "<TEXT>"])));
    };
    if cx.json() {
        let commands = found.iter().map(|said| json!({ "path": split(&said.path), "summary": said.summary }));
        return cx.print_json(&json!({ "commands": commands.collect::<Vec<_>>() }));
    }
    if found.is_empty() {
        cx.tell(&format!("No commands match \"{}\".", question.trim()));
        return Ok(());
    }
    let width = found.iter().map(|said| said.path.len()).max().unwrap_or_default();
    let lines = found.iter().map(|said| format!("  arbol {:<width$}  {}\n", said.path, said.summary));
    cx.print(lines.collect::<String>().as_bytes())
}
