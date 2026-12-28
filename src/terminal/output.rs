//! An answer as a person reads it, or as one JSON document.
//!
//! stdout holds the answer and nothing else: a list, a resource, or the id of what a change made. A terminal
//! gets aligned columns that fit it; a pipe gets every value whole, separated by tabs, always in the same
//! columns. Receipts, notes and next steps go to stderr.

use jiff::{Timestamp, tz::TimeZone};
use serde_json::{Map, Value, json};
use unicode_width::UnicodeWidthStr;

use crate::{
    api::catalog::{self, Command},
    failure::{Failure, Next, Result},
    terminal::context::Context,
};

// ---------------------------------------------------------------------------------------------------- text

/// What is not seen, and changes how the text around it is read.
fn is_hidden(c: char) -> bool {
    matches!(c, '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{2069}' | '\u{feff}')
}

/// A whole answer whose control and hidden characters are written as JSON escapes them: a document stays the same,
/// and a terminal only shows it.
pub fn escaped(text: &str) -> String {
    let mut escaped = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '\n' | '\t' => escaped.push(c),
            c if c.is_control() || is_hidden(c) => escaped.push_str(&format!("\\u{:04x}", u32::from(c))),
            c => escaped.push(c),
        }
    }
    escaped
}

/// Text from elsewhere is data: it cannot move the cursor, hide itself or pretend to be this CLI.
pub fn clean(text: &str) -> String {
    text.chars()
        .filter(|c| !is_hidden(*c))
        .flat_map(|c| match c {
            '\n' => vec!['\\', 'n'],
            '\t' => vec!['\\', 't'],
            c if c.is_control() => vec![],
            c => vec![c],
        })
        .collect()
}

/// A letter without its accent, as names and searches compare them.
pub fn unaccented(c: char) -> char {
    match c {
        'á' | 'à' | 'ä' | 'â' | 'ã' => 'a',
        'é' | 'è' | 'ë' | 'ê' => 'e',
        'í' | 'ì' | 'ï' | 'î' => 'i',
        'ó' | 'ò' | 'ö' | 'ô' | 'õ' => 'o',
        'ú' | 'ù' | 'ü' | 'û' => 'u',
        'ñ' => 'n',
        c => c,
    }
}

/// One of a collection: `agents` is `agent`, `queries` is `query`. The generator names options the same way.
pub fn singular(word: &str) -> String {
    let consonant = |stem: &str| ["ss", "x", "ch", "sh"].iter().any(|end| stem.ends_with(end));
    match word {
        word if word.ends_with("ies") => format!("{}y", &word[..word.len() - 3]),
        word if word.ends_with("es") && consonant(&word[..word.len() - 2]) => word[..word.len() - 2].into(),
        word if word.ends_with('s') && !word.ends_with("ss") => word[..word.len() - 1].into(),
        word => word.into(),
    }
}

/// `appointmentId` as `Appointment ID`.
pub fn title(name: &str) -> String {
    let name = clean(name);
    let spaced =
        name.chars().flat_map(|c| if c.is_uppercase() { vec![' ', c.to_ascii_lowercase()] } else { vec![c] });
    let spaced: String = spaced.map(|c| if ['_', '-'].contains(&c) { ' ' } else { c }).collect();
    let word = |word: &str| match word {
        "id" | "url" | "api" | "eps" | "ips" | "ai" | "sql" | "rips" => word.to_uppercase(),
        "ids" | "urls" => format!("{}s", word[..word.len() - 1].to_uppercase()),
        word => {
            let mut letters = word.chars();
            letters.next().map(|first| first.to_uppercase().chain(letters).collect()).unwrap_or_default()
        }
    };
    spaced.split_whitespace().map(word).collect::<Vec<_>>().join(" ")
}

/// Prose broken between words where a line ends, its other lines under the first. A word is never broken: it
/// may be an id, a path or an address.
pub fn wrap(text: &str, width: usize, indent: usize) -> String {
    let room = width.saturating_sub(indent).max(20);
    let mut lines = vec![String::new()];
    for word in text.split(' ') {
        let line = lines.last_mut().expect("a line");
        if !line.is_empty() && line.width() + 1 + word.width() > room {
            lines.push(word.into());
        } else {
            line.push_str(if line.is_empty() { "" } else { " " });
            line.push_str(word);
        }
    }
    lines.join(&format!("\n{}", " ".repeat(indent)))
}

/// Where a value is shown, which decides how it is written.
#[derive(Clone, Copy, PartialEq)]
enum Place {
    /// A column of a terminal's table.
    Table,
    /// A row of its own.
    Row,
    /// A pipe, which reads whole values: an instant keeps its exact time, with the organization's hour in sight.
    Pipe,
    /// Data somebody computes with, as it came.
    Raw,
}

/// How values are written: where, how wide that is, and in whose time zone.
#[derive(Clone)]
struct Look {
    place: Place,
    width: usize,
    /// None when nobody knows it: hours stay as the API writes them for a program, and are this machine's for a
    /// person.
    zone: Option<TimeZone>,
}

/// What names a thing, best first: an object is written by it on one line.
const NAMES: [&str; 7] = ["displayName", "fullName", "name", "title", "label", "text", "code"];

/// How long ago something was, while that says more than a date.
fn age(moment: Timestamp) -> Option<String> {
    let seconds = Timestamp::now().as_second() - moment.as_second();
    Some(match seconds {
        0..60 => format!("{seconds}s"),
        60..3_600 => format!("{}m", seconds / 60),
        3_600..86_400 => format!("{}h", seconds / 3_600),
        86_400..604_800 => format!("{}d", seconds / 86_400),
        _ => return None,
    })
}

impl Look {
    fn new(cx: &Context) -> Self {
        let place = if cx.terminals.stdout { Place::Table } else { Place::Pipe };
        let zone = cx.zone.borrow().clone();
        Self { place, width: if cx.terminals.stdout { cx.width } else { 120 }, zone }
    }

    fn at(&self, place: Place, width: usize) -> Self {
        Self { place, width, zone: self.zone.clone() }
    }

    fn moment(&self, name: &str, moment: Timestamp) -> String {
        let local = moment.to_zoned(self.zone.clone().unwrap_or_else(TimeZone::system));
        // When a record changed is read as an age; anything else, such as an appointment, by its hour.
        let record = ["createdAt", "updatedAt"].contains(&name);
        match self.place {
            Place::Table if record => age(moment).unwrap_or_else(|| local.strftime("%b %-d, %Y").to_string()),
            Place::Row => {
                let ago = age(moment).filter(|_| record).map(|age| format!(" ({age} ago)"));
                format!("{}{}", local.strftime("%Y-%m-%d %H:%M %Z"), ago.unwrap_or_default())
            }
            Place::Table => local.strftime("%Y-%m-%d %H:%M").to_string(),
            Place::Pipe | Place::Raw => local.strftime("%Y-%m-%dT%H:%M:%S%.f%:z").to_string(),
        }
    }

    /// A value on one line; none for one that does not fit there. An object is written by its name.
    fn cell(&self, name: &str, value: &Value) -> Option<String> {
        let exact = [Place::Pipe, Place::Raw].contains(&self.place);
        let keeps_hours = self.place == Place::Raw || exact && self.zone.is_none();
        Some(match value {
            Value::Null => String::new(),
            Value::Bool(yes) if exact => yes.to_string(),
            Value::Bool(yes) => if *yes { "yes" } else { "no" }.into(),
            Value::String(text) => match text.parse::<Timestamp>() {
                Ok(time) if !keeps_hours => self.moment(name, time),
                _ => clean(text),
            },
            Value::Array(items) if items.iter().all(|item| !item.is_object() && !item.is_array()) => {
                let items = items.iter().filter_map(|item| self.cell(name, item));
                items.collect::<Vec<_>>().join(if exact { "," } else { ", " })
            }
            Value::Object(fields) => {
                let own = NAMES.iter().find_map(|key| fields.get(*key).filter(|value| value.is_string()));
                return own.and_then(|own| self.cell(name, own));
            }
            // Things are said by their names, to a person: whoever computes with them reads the JSON.
            Value::Array(items) if self.place == Place::Table && items.iter().all(Value::is_object) => {
                let names = items.iter().map(|item| self.cell(name, item));
                return names.collect::<Option<Vec<_>>>().map(|names| names.join(", "));
            }
            Value::Array(_) => return None,
            number => number.to_string(),
        })
    }

    /// The same, for a value somebody asked for by its name: what does not fit on a line is JSON.
    fn whole(&self, name: &str, value: &Value) -> String {
        self.cell(name, value).unwrap_or_else(|| clean(&value.to_string()))
    }
}

fn is_identifier(name: &str) -> bool {
    name == "id" || name.ends_with("Id") || name.to_lowercase().ends_with("url")
}

fn shorten(text: &str, width: usize) -> String {
    if text.width() <= width {
        return text.into();
    }
    let mut short = String::new();
    for c in text.chars() {
        if short.width() + 2 > width {
            break;
        }
        short.push(c);
    }
    format!("{}…", short.trim_end())
}

// -------------------------------------------------------------------------------------------------- grids

/// Cells under headings, however they came.
struct Grid {
    headings: Vec<String>,
    rows: Vec<Vec<String>>,
}

impl Grid {
    /// One row a line and one tab between columns, for `cut`, `grep` and agents.
    fn separated(&self) -> String {
        let lines = std::iter::once(&self.headings).chain(&self.rows);
        lines.map(|cells| format!("{}\n", cells.join("\t"))).collect()
    }

    fn widths(&self) -> Vec<usize> {
        let widest = |at: usize| self.rows.iter().map(|row| row[at].width()).max().unwrap_or_default();
        self.headings.iter().enumerate().map(|(at, heading)| widest(at).max(heading.width())).collect()
    }

    fn fits(&self, width: usize) -> bool {
        self.widths().iter().map(|width| width + 2).sum::<usize>() <= width
    }

    fn aligned(&self) -> String {
        let widths = self.widths();
        let line = |cells: &Vec<String>| {
            let padded = cells
                .iter()
                .zip(&widths)
                .map(|(cell, width)| format!("{cell}{}", " ".repeat(width.saturating_sub(cell.width()))));
            format!("  {}\n", padded.collect::<Vec<_>>().join("  ").trim_end())
        };
        std::iter::once(&self.headings).chain(&self.rows).map(line).collect()
    }

    /// A short block per row, when its columns do not fit side by side.
    fn blocks(&self) -> String {
        let label = self.headings.iter().map(|heading| heading.width()).max().unwrap_or_default().max(14) + 2;
        let block = |row: &Vec<String>| {
            let lines = self.headings.iter().zip(row).filter(|(_, cell)| !cell.is_empty());
            lines.map(|(heading, cell)| format!("  {heading:<label$}{cell}\n")).collect::<String>()
        };
        self.rows.iter().map(block).collect::<Vec<_>>().join("\n")
    }

    /// As its reader takes it, with every column it has.
    fn shown(&self, look: &Look) -> String {
        match look.place {
            Place::Pipe => self.separated(),
            _ if self.fits(look.width) => self.aligned(),
            _ => self.blocks(),
        }
    }
}

// --------------------------------------------------------------------------------------------------- lists

const FIRST: [&str; 13] = [
    "id",
    "name",
    "displayName",
    "fullName",
    "title",
    "label",
    "status",
    "state",
    "kind",
    "type",
    "startsAt",
    "startAt",
    "date",
];
const WIDEST: usize = 40;
/// How many fields a row says when it is a block of its own.
const BLOCK: usize = 8;

/// What a list's items hold, or the answer when it is not a list: each field with its schema.
fn holds(command: &Command) -> (Vec<(String, Value)>, Map<String, Value>) {
    let schemas = catalog::reached(&command.result_schema);
    let answer = catalog::properties(&command.result_schema, &schemas);
    let Some(items) = &command.items else { return (answer, schemas) };
    let list =
        answer.iter().find(|(name, _)| name == items).map(|(_, list)| list.clone()).unwrap_or_default();
    let found = catalog::properties(&plain(&list, &schemas)["items"], &schemas);
    (found, schemas)
}

/// A schema behind its reference and without the `null` it may also be.
fn plain(schema: &Value, schemas: &Map<String, Value>) -> Value {
    if let Some(name) = schema["$ref"].as_str().and_then(|name| name.strip_prefix("#/components/schemas/")) {
        return schemas.get(name).map(|schema| plain(schema, schemas)).unwrap_or_default();
    }
    let branches = ["anyOf", "oneOf"].iter().filter_map(|key| schema[key].as_array()).flatten();
    let values: Vec<&Value> = branches.filter(|branch| branch["type"] != "null").collect();
    match values.as_slice() {
        [only] => plain(only, schemas),
        _ => schema.clone(),
    }
}

/// Whether every value of a schema is written on one line.
fn is_flat(schema: &Value, schemas: &Map<String, Value>) -> bool {
    let schema = plain(schema, schemas);
    let is_nested = |schema: &Value| schema["type"] == "object" || schema["properties"].is_object();
    let is_scalar = |schema: Value| {
        let branches = ["anyOf", "oneOf"].iter().filter_map(|key| schema[key].as_array()).flatten();
        let mut all = branches.map(|branch| plain(branch, schemas)).chain([schema.clone()]);
        !all.any(|way| is_nested(&way) || way["type"] == "array")
    };
    match () {
        () if is_nested(&schema) => NAMES.iter().any(|name| schema["properties"].get(*name).is_some()),
        () if schema["type"] == "array" => is_scalar(plain(&schema["items"], schemas)),
        () => is_scalar(schema),
    }
}

/// The columns of a list for a program: the ones that matter most of those its schema writes on a line, whatever
/// the rows hold, so that each is always in the same place. `--fields` names any others.
pub fn contract(command: &Command) -> Vec<String> {
    let (found, schemas) = holds(command);
    let is_thing = |schema: &Value| plain(schema, &schemas)["properties"].is_object();
    let flat = found.into_iter().filter(|(name, schema)| name != "object" && is_flat(schema, &schemas));
    let mut names: Vec<(usize, String)> =
        flat.map(|(name, schema)| (rank(&name, is_thing(&schema)), name)).collect();
    names.sort_by_key(|(rank, _)| *rank);
    names.into_iter().map(|(_, name)| name).take(BLOCK).collect()
}

/// What tells rows apart comes first, then the things they are about, and other identifiers last.
fn rank(name: &str, is_thing: bool) -> usize {
    let after = match name {
        _ if is_thing => 0,
        "createdAt" | "updatedAt" => 2,
        // A paragraph is read in the resource, and not in a list.
        "body" | "content" | "description" | "firstMessage" | "instructions" | "note" | "notes"
        | "summary" => 3,
        name if is_identifier(name) => 4,
        _ => 1,
    };
    FIRST.iter().position(|first| *first == name).unwrap_or(FIRST.len() + after)
}

/// The value at `patient.name`.
fn lookup<'a>(item: &'a Value, path: &str) -> &'a Value {
    path.split('.').fold(item, |value, key| &value[key])
}

/// The columns some of the items say something in.
fn said(items: &[Value], look: &Look) -> Vec<String> {
    let mut names: Vec<String> = Vec::new();
    for name in items.iter().filter_map(Value::as_object).flat_map(|item| item.keys()) {
        if name != "object" && !names.contains(name) {
            names.push(name.clone());
        }
    }
    names.retain(|name| {
        items.iter().any(|item| look.cell(name, &item[name.as_str()]).is_some_and(|text| !text.is_empty()))
    });
    names.sort_by_key(|name| {
        let any = |is: fn(&Value) -> bool| items.iter().any(|item| is(&item[name.as_str()]));
        // A yes or a no tells rows apart the least.
        (rank(name, any(Value::is_object)), any(Value::is_boolean))
    });
    names
}

fn grid(items: &[Value], names: &[String], look: &Look, whole: bool) -> Grid {
    let cell = |item: &Value, name: &String| {
        let own = name.rsplit('.').next().unwrap_or(name);
        let text = if whole {
            look.whole(own, lookup(item, name))
        } else {
            look.cell(own, lookup(item, name)).unwrap_or_default()
        };
        if look.place == Place::Pipe || is_identifier(own) { text } else { shorten(&text, WIDEST) }
    };
    Grid {
        headings: names.iter().map(|name| title(&name.replace('.', " "))).collect(),
        rows: items.iter().map(|item| names.iter().map(|name| cell(item, name)).collect()).collect(),
    }
}

/// A list's rows, and the fields they leave out.
///
/// `chosen` are the columns somebody named, in their order, and `contract` the ones a program counts on.
fn rows(items: &[Value], chosen: &[String], contract: &[String], look: &Look) -> (String, Vec<String>) {
    if items.iter().any(|item| !item.is_object()) {
        return (items.iter().map(|item| format!("{}\n", look.whole("", item))).collect(), vec![]);
    }
    if !chosen.is_empty() {
        return (grid(items, chosen, look, true).shown(look), vec![]);
    }
    let mut every: Vec<&String> = Vec::new();
    for name in items.iter().filter_map(Value::as_object).flat_map(|item| item.keys()) {
        if name != "object" && !every.contains(&name) {
            every.push(name);
        }
    }
    let left_out = |shown: &[String]| -> Vec<String> {
        every.iter().filter(|name| !shown.contains(name)).map(|name| clean(name)).collect()
    };
    if look.place == Place::Pipe {
        let names = if contract.is_empty() { said(items, look) } else { contract.to_vec() };
        return (grid(items, &names, look, false).separated(), left_out(&names));
    }
    let names = said(items, look);
    // The widest set that fits, from the columns that matter most.
    let fitting = names.iter().fold(Vec::new(), |mut fitting: Vec<String>, name| {
        fitting.push(name.clone());
        if !grid(items, &fitting, look, false).fits(look.width) {
            fitting.pop();
        }
        fitting
    });
    // An id is never cut: when it leaves no room for anything else, each item is a short block.
    if fitting.len() < 2 && names.len() > 1 {
        let names = &names[..names.len().min(BLOCK)];
        return (grid(items, names, look, false).blocks(), left_out(names));
    }
    (grid(items, &fitting, look, false).aligned(), left_out(&fitting))
}

/// Some names, and how many more there are.
pub fn some<T: AsRef<str>>(names: &[T], most: usize) -> String {
    let named = names.iter().take(most).map(AsRef::as_ref).collect::<Vec<&str>>().join(", ");
    match names.len().saturating_sub(most) {
        0 => named,
        more => format!("{named}, and {more} more"),
    }
}

/// What a command's answer holds, or each item of its list: what `--fields` chooses from.
pub fn answer_fields(command: &Command) -> Vec<String> {
    holds(command).0.into_iter().map(|(name, _)| name).filter(|name| name != "object").collect()
}

/// What each object of a command's answer holds: `patient.name`.
pub fn inner_fields(command: &Command) -> Vec<String> {
    let (fields, schemas) = holds(command);
    let inner = |(name, schema): &(String, Value)| {
        let found = catalog::properties(&plain(schema, &schemas), &schemas);
        found.into_iter().map(|(inner, _)| format!("{name}.{inner}")).collect::<Vec<_>>()
    };
    fields.iter().flat_map(inner).collect()
}

/// `1.4 MB`, in decimal units.
pub fn size(bytes: u64) -> String {
    match bytes {
        0..1_000 => format!("{bytes} bytes"),
        1_000..1_000_000 => format!("{:.1} kB", bytes as f64 / 1e3),
        _ => format!("{:.1} MB", bytes as f64 / 1e6),
    }
}

/// Rows of the CLI's own, such as its profiles.
pub fn list(cx: &Context, items: &[Value], columns: &[&str]) -> Result<()> {
    let columns: Vec<String> = columns.iter().map(|name| name.to_string()).collect();
    cx.print(rows(items, &columns, &[], &Look::new(cx)).0.as_bytes())
}

/// The rows of a query, under the names it gave its columns: `{ columns: [{ name }], rows: [[…]] }`.
fn query(answer: &Value) -> Option<Grid> {
    let columns = answer["columns"].as_array()?;
    let rows = answer["rows"].as_array()?;
    let headings: Vec<String> =
        columns.iter().map(|column| column["name"].as_str().map(clean)).collect::<Option<_>>()?;
    // Its values are data somebody computes with: exact, in every place.
    let look = Look { place: Place::Raw, width: 0, zone: None };
    let row = |row: &Value| {
        let cells = row.as_array().filter(|cells| cells.len() == headings.len())?;
        Some(cells.iter().map(|value| look.whole("", value)).collect())
    };
    let rows = rows.iter().map(row).collect::<Option<_>>()?;
    Some(Grid { headings, rows })
}

// ------------------------------------------------------------------------------------------------ resources

const LABEL: usize = 16;
const SHOWN: usize = 5;

/// One resource, field by field.
fn details(value: &Value, indent: usize, look: &Look) -> String {
    let pad = " ".repeat(indent);
    let look = &look.at(if look.place == Place::Pipe { Place::Pipe } else { Place::Row }, look.width);
    let Value::Object(fields) = value else {
        let text = Some(look.whole("", value)).filter(|text| !text.is_empty());
        return text.map(|text| format!("{pad}{text}\n")).unwrap_or_default();
    };
    // Its values line up under each other, whatever its longest label is.
    let longest =
        fields.iter().filter(|(_, value)| look.cell("", value).is_some_and(|text| !text.is_empty()));
    let longest = longest.map(|(name, _)| title(name).width() + 2).max().unwrap_or_default().clamp(LABEL, 30);
    let field = |(name, value): (&String, &Value)| {
        let label = title(name);
        match value {
            Value::Null => String::new(),
            Value::String(text) if text.is_empty() => String::new(),
            Value::Object(inner) if inner.is_empty() => String::new(),
            Value::Object(_) => format!("{pad}{label}\n{}", details(value, indent + 2, look)),
            Value::Array(items) if items.is_empty() => String::new(),
            Value::Array(items) if items.iter().any(|item| item.is_object() || item.is_array()) => {
                let inside = look.at(Place::Table, look.width.saturating_sub(indent).max(40));
                let (table, _) = rows(&items[..items.len().min(SHOWN)], &[], &[], &inside);
                let table: String = table.lines().map(|line| format!("{pad}{line}\n")).collect();
                let more = match items.len().saturating_sub(SHOWN) {
                    0 => String::new(),
                    more => format!("{pad}  and {more} more, with --json\n"),
                };
                format!("{pad}{label} ({})\n{table}{more}", items.len())
            }
            value => {
                let text = look.whole(name, value);
                format!("{pad}{label:<longest$}{text}\n")
            }
        }
    };
    fields.iter().filter(|(name, _)| *name != "object").map(field).collect()
}

// --------------------------------------------------------------------------------------------------- fields

/// Refuse a field the answer does not have before asking for it, naming the ones it has.
pub fn check_fields(command: &Command, fields: &[String]) -> Result<()> {
    let known: Vec<String> = match fields.is_empty() {
        true => vec![],
        false => holds(command).0.into_iter().map(|(name, _)| name).collect(),
    };
    let first = |field: &String| field.split('.').next().unwrap_or_default().to_string();
    let refuse = |unknown: &String, known: &[String]| {
        Err(Failure::usage(format!("The answer has no field {}.", clean(unknown)))
            .row("Fields", known.join(", "))
            .data("fields", json!(known)))
    };
    if let Some(unknown) = fields.iter().find(|field| !known.is_empty() && !known.contains(&first(field))) {
        return refuse(unknown, &known);
    }
    // What an object holds is known too, when the API says it.
    let nested = |field: &&String| field.contains('.');
    let inner = if fields.iter().any(|field| nested(&field)) { inner_fields(command) } else { vec![] };
    let declared = |field: &String| -> Vec<String> {
        let within = format!("{}.", first(field));
        inner.iter().filter(|name| name.starts_with(&within)).cloned().collect()
    };
    let is_known = |field: &String, declared: &[String]| {
        let two = field.split('.').take(2).collect::<Vec<_>>().join(".");
        declared.is_empty() || declared.contains(&two)
    };
    match fields.iter().filter(nested).find(|field| !is_known(field, &declared(field))) {
        Some(unknown) => refuse(unknown, &declared(unknown)),
        None => Ok(()),
    }
}

/// Only the chosen fields of an object; `patient.name` keeps its place inside `patient`.
fn choose(value: Value, fields: &[String]) -> Value {
    let Value::Object(object) = value else { return value };
    let mut chosen = Map::new();
    for field in fields {
        let (first, rest) =
            field.split_once('.').map_or((field.as_str(), None), |(first, rest)| (first, Some(rest)));
        let Some(found) = object.get(first) else { continue };
        let found = match rest {
            None => found.clone(),
            Some(rest) => choose(found.clone(), &[rest.to_string()]),
        };
        match (chosen.get_mut(first), found) {
            (Some(Value::Object(before)), Value::Object(more)) => before.extend(more),
            (_, found) => {
                chosen.insert(first.into(), found);
            }
        }
    }
    Value::Object(chosen)
}

/// `--fields`, on a list's items or on the answer.
pub fn select(answer: &mut Value, items: Option<&str>, fields: &[String]) {
    if fields.is_empty() {
        return;
    }
    match items.and_then(|items| answer.get_mut(items)).and_then(Value::as_array_mut) {
        Some(list) => list.iter_mut().for_each(|item| *item = choose(item.take(), fields)),
        None => *answer = choose(answer.take(), fields),
    }
}

/// Take the credentials a command was given out of what it answers: they were typed to be used, not repeated.
pub fn withhold(answer: &mut Value, secrets: &[&str]) {
    match answer {
        Value::Object(fields) => {
            fields.retain(|name, _| !secrets.contains(&name.as_str()));
            fields.values_mut().for_each(|value| withhold(value, secrets));
        }
        Value::Array(items) => items.iter_mut().for_each(|item| withhold(item, secrets)),
        _ => {}
    }
}

// ---------------------------------------------------------------------------------------------------- show

/// A time the CLI worked out: with its hour for a person, and whole for a program.
pub fn when(cx: &Context, time: &str) -> String {
    let place = if cx.terminals.stderr { Place::Row } else { Place::Pipe };
    Look::new(cx).at(place, cx.width).whole("", &json!(time))
}

/// The few fields that tell a person which resource this is: its name, its state, when it is and who it is about.
pub fn telling(found: &Value) -> Map<String, Value> {
    let look = Look { place: Place::Raw, width: 0, zone: None };
    let fields = found.as_object().into_iter().flatten();
    let mut told: Vec<(usize, &String, Value)> = fields
        .filter(|(name, _)| {
            !["object", "createdAt", "updatedAt"].contains(&name.as_str()) && !is_identifier(name)
        })
        .filter_map(|(name, value)| {
            let text = look.cell(name, value).filter(|text| !text.is_empty())?;
            let value = if value.is_object() { json!(text) } else { value.clone() };
            Some((rank(name, found[name.as_str()].is_object()), name, value))
        })
        .collect();
    told.sort_by_key(|(rank, ..)| *rank);
    told.into_iter().take(4).map(|(_, name, value)| (name.clone(), value)).collect()
}

/// Those fields as rows for a person.
pub fn rows_of(cx: &Context, found: &Map<String, Value>) -> Vec<(String, String)> {
    let look = Look::new(cx).at(Place::Row, cx.width);
    found.iter().map(|(name, value)| (title(name), shorten(&look.whole(name, value), 160))).collect()
}

/// What a change hands over besides the resource: an address to open, or why part of it failed.
fn delivered(answer: &Value) -> Vec<(String, String)> {
    let is_delivered = |name: &str| {
        let name = name.to_lowercase();
        name.ends_with("url") || name.contains("error")
    };
    let fields = answer.as_object().into_iter().flatten();
    let found = fields.flat_map(|(name, value)| match value {
        Value::Object(inner) => {
            inner.iter().map(|(key, value)| (format!("{name} {key}"), key, value)).collect::<Vec<_>>()
        }
        value => vec![(name.clone(), name, value)],
    });
    let found = found.filter(|(_, key, _)| is_delivered(key));
    found.filter_map(|(label, _, value)| Some((title(&label), clean(value.as_str()?)))).collect()
}

/// What a list says when it is empty, and how to go on from it.
pub struct Around {
    pub empty: String,
    /// The command that makes the first one.
    pub first: Option<Next>,
    /// The command for the page after this one.
    pub next: Option<Next>,
}

/// A list: its rows on stdout, and on stderr what is said beside them, what they leave out and how to go on.
pub fn show_list(
    cx: &Context,
    command: &Command,
    answer: &Value,
    items: &str,
    fields: &[String],
    around: &Around,
) -> Result<()> {
    let look = Look::new(cx);
    let list = answer[items].as_array().map(Vec::as_slice).unwrap_or_default();
    // While there is more, how to go on says where. The last page of a feed tells where it goes on another day.
    let paging = |name: &str| name == "nextPage" && answer["hasMore"] == true;
    let beside: Vec<(&String, &Value)> = answer
        .as_object()
        .into_iter()
        .flatten()
        .filter(|(name, value)| {
            ![items, "object", "pageInfo", "hasMore", "url"].contains(&name.as_str())
                && !paging(name)
                && !value.is_null()
        })
        .collect();
    let row = look.at(Place::Row, look.width);
    let said = beside.iter().filter_map(|(name, value)| Some((name, row.cell(name, value)?)));
    let said = said.filter(|(_, text)| !text.is_empty());
    let said: Vec<(String, String)> = said.map(|(name, text)| (title(name), text)).collect();
    cx.rows(&said);
    let contract = if fields.is_empty() { contract(command) } else { fields.to_vec() };
    if list.is_empty() {
        if !cx.terminals.stdout && !contract.is_empty() {
            cx.print(grid(&[], &contract, &look, false).separated().as_bytes())?;
        }
        cx.tell(&around.empty);
        around.first.iter().for_each(|next| cx.guide(next));
        return Ok(());
    }
    if !said.is_empty() {
        cx.tell("");
    }
    let (text, left_out) = rows(list, fields, &contract, &look);
    cx.print(text.as_bytes())?;
    let nested =
        beside.iter().filter(|(name, value)| row.cell(name, value).is_none()).map(|(name, _)| title(name));
    let nested: Vec<String> = nested.collect();
    if !nested.is_empty() {
        cx.tell(&format!("\n  With --json, also {}.", nested.join(", ")));
    }
    if !left_out.is_empty() && cx.attended() {
        cx.tell("");
        cx.note(&format!("More with --fields: {}.", some(&left_out, 10)));
    }
    if let Some(next) = &around.next {
        cx.tell(&format!("\n  {} shown, and there are more. --all gets every one.", list.len()));
        cx.suggest(next);
    }
    Ok(())
}

pub fn show_resource(cx: &Context, answer: &Value) -> Result<()> {
    let look = Look::new(cx);
    let Some(grid) = query(answer) else {
        return cx.print(details(answer, if cx.terminals.stdout { 2 } else { 0 }, &look).as_bytes());
    };
    cx.print(grid.shown(&look).as_bytes())?;
    let count = grid.rows.len();
    if answer["truncated"] == true {
        cx.warn(
            "truncated",
            &format!("There are more rows than these {count}. Narrow the query to get the rest."),
        );
    } else if cx.terminals.stdout {
        cx.tell(&format!("\n  {count} {}", if count == 1 { "row" } else { "rows" }));
    }
    Ok(())
}

/// What a change did: a receipt for a person on stderr and, for whoever is not at the terminal, the bare id
/// on stdout, so that `id=$(arbol …)` works.
pub fn show_change(
    cx: &Context,
    answer: &Value,
    outcome: &str,
    resource: &str,
    next: Option<&Next>,
) -> Result<()> {
    let own = |holder: &Value, key: &str| holder[key].as_str().map(clean).filter(|text| !text.is_empty());
    let id = own(answer, &format!("{resource}Id"))
        .or_else(|| own(&answer[resource], "id"))
        .or_else(|| own(answer, "id"));
    let name = |holder: &Value| NAMES[..4].iter().find_map(|key| own(holder, key));
    let name = name(answer).or_else(|| name(&answer[resource]));
    let target = name.as_ref().or(id.as_ref()).cloned().unwrap_or_default();
    cx.done(&title(outcome), &target);
    let told = telling(answer);
    let rows = rows_of(cx, &told).into_iter().chain(delivered(answer)).filter(|(_, text)| *text != target);
    let label = format!("{} ID", title(resource)).trim_start().replace("ID ID", "ID");
    let own = id.iter().filter(|id| **id != target).map(|id| (label.clone(), id.clone()));
    cx.rows(&rows.chain(own).collect::<Vec<_>>());
    if let Some(id) = id.filter(|_| cx.captured()) {
        cx.print(format!("{id}\n").as_bytes())?;
    }
    if let Some(next) = next {
        cx.guide(next);
    }
    Ok(())
}

/// An answer that is an object also says what was done and which command goes on. A field of its own stays.
pub fn with_outcome(answer: Value, outcome: Option<&str>, next: Option<&Next>) -> Value {
    let mut fields = match answer {
        Value::Object(fields) => fields,
        Value::Null if outcome.is_some() => Map::new(),
        answer => return answer,
    };
    if let Some(outcome) = outcome {
        fields.entry("outcome").or_insert_with(|| json!(outcome));
    }
    if let Some(next) = next {
        fields.entry("next").or_insert_with(|| json!([next.json()]));
    }
    Value::Object(fields)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn items() -> Vec<Value> {
        vec![json!({
            "id": "apt_01m45h8q2rf3t9w6y7z0b1c2d3", "object": "appointment", "status": "booked",
            "notes": "x".repeat(60), "active": true, "none": null, "patient": { "name": "Ana\tPaz" },
            "startsAt": "2026-12-23T13:30:00Z", "intake": { "deep": [1] },
            "services": [{ "id": "s1", "name": "Eco" }, { "id": "s2", "name": "Rayos" }], "steps": [{ "id": "1" }],
        })]
    }

    fn look(place: Place, width: usize) -> Look {
        Look { place, width, zone: TimeZone::get("America/Bogota").ok() }
    }

    #[test]
    fn remote_text_cannot_control_the_terminal() {
        assert_eq!(clean("a\u{1b}[31mb\u{202e}c\nd"), "a[31mbc\\nd");
    }

    #[test]
    fn a_terminal_gets_what_fits_whole_ids_and_the_organizations_hours() {
        let (shown, left_out) = rows(&items(), &[], &[], &look(Place::Table, 100));
        assert!(shown.starts_with("  ID"), "{shown}");
        // What it has several of is said by name, and a yes or a no comes last.
        let row = "apt_01m45h8q2rf3t9w6y7z0b1c2d3  booked  2026-12-23 08:30  Ana\\tPaz  Eco, Rayos  yes";
        assert!(shown.contains(row), "{shown}");
        assert!(!shown.contains("Notes") && !shown.contains("None") && !shown.contains("Object"), "{shown}");
        assert_eq!(left_out, ["notes", "none", "intake", "steps"]);
        let (narrow, _) = rows(&items(), &[], &[], &look(Place::Table, 36));
        assert!(narrow.contains("  ID              apt_01m45h8q2rf3t9w6y7z0b1c2d3\n"), "{narrow}");
    }

    #[test]
    fn a_pipe_gets_every_value_whole_in_the_columns_it_counts_on() {
        let contract = ["id", "status", "notes", "active", "none", "patient", "never"].map(String::from);
        let (shown, _) = rows(&items(), &[], &contract, &look(Place::Pipe, 0));
        let rows: Vec<Vec<&str>> = shown.lines().map(|line| line.split('\t').collect()).collect();
        assert_eq!(rows[0], ["ID", "Status", "Notes", "Active", "None", "Patient", "Never"]);
        assert_eq!(rows[1][2].len(), 60);
        assert_eq!((rows[1][3], rows[1][4], rows[1][5], rows[1][6]), ("true", "", "Ana\\tPaz", ""));
    }

    #[test]
    fn named_columns_come_in_their_order_whatever_they_hold() {
        let chosen = ["patient.name", "startsAt", "intake", "none"].map(String::from);
        let (shown, _) = rows(&items(), &chosen, &[], &look(Place::Pipe, 0));
        assert_eq!(
            shown,
            "Patient Name\tStarts At\tIntake\tNone\nAna\\tPaz\t2026-12-23T08:30:00-05:00\t{\"deep\":[1]}\t\n"
        );
    }

    #[test]
    fn a_query_is_a_table_of_its_own_columns() {
        let answer = json!({
            "columns": [{ "name": "city" }, { "name": "city" }, { "name": "n" }],
            "rows": [["Bogotá", null, 3], ["Cali", "x", 1.5]], "rowCount": 2,
        });
        let grid = query(&answer).unwrap();
        assert_eq!(grid.separated(), "city\tcity\tn\nBogotá\t\t3\nCali\tx\t1.5\n");
        assert_eq!(grid.aligned(), "  city    city  n\n  Bogotá        3\n  Cali    x     1.5\n");
        assert!(query(&json!({ "columns": ["a"], "rows": [] })).is_none());
    }

    #[test]
    fn a_resource_shows_its_lists_as_tables() {
        let answer = json!({ "name": "Ana", "visits": (0..7).map(|n| json!({ "id": n, "room": "A" })).collect::<Vec<_>>() });
        let shown = details(&answer, 2, &look(Place::Table, 80));
        assert!(
            shown.starts_with("  Name            Ana\n  Visits (7)\n    ID  Room\n    0   A\n"),
            "{shown}"
        );
        assert!(shown.ends_with("    and 2 more, with --json\n"), "{shown}");
    }

    #[test]
    fn fields_keep_the_shape_of_what_they_choose() {
        let value = json!({ "id": "1", "patient": { "name": "Ana", "age": 3, "phone": "x" }, "other": 1 });
        let fields = ["id", "patient.name", "patient.age"].map(String::from);
        assert_eq!(choose(value, &fields), json!({ "id": "1", "patient": { "name": "Ana", "age": 3 } }));
    }

    #[test]
    fn a_credential_that_was_typed_is_not_repeated() {
        let mut answer = json!({ "account": "x", "login": { "password": "p", "username": "u" }, "all": [{ "password": "p" }] });
        withhold(&mut answer, &["password"]);
        assert_eq!(answer, json!({ "account": "x", "login": { "username": "u" }, "all": [{}] }));
    }

    #[test]
    fn words_agree_with_the_generator() {
        let words = [
            ("agents", "agent"),
            ("queries", "query"),
            ("classes", "class"),
            ("eval-cases", "eval-case"),
            ("access", "access"),
        ];
        words.iter().for_each(|(many, one)| assert_eq!(singular(many), *one));
        assert_eq!(title("appointmentId"), "Appointment ID");
    }
}
