//! The files that go to the API: as a request's whole body, or as base64 inside its JSON.
//!
//! In the JSON a file is named as `@path` wherever the API takes its bytes, however deep. The bytes are read, and
//! its media type and name are filled in where the API asks for them and nobody said them.

use std::{fs, path::Path};

use base64::{Engine, engine::general_purpose::STANDARD as BASE64};
use serde_json::{Map, Value, json};

use super::{
    catalog::{self, Command},
    input::Input,
};
use crate::{
    failure::{Failure, Result, cause},
    terminal::{
        context::Context,
        output::{clean, some},
    },
};

/// A file, and what it says of itself.
pub struct File {
    pub bytes: Vec<u8>,
    pub kind: Option<&'static str>,
    pub name: Option<String>,
}

impl File {
    /// Read a file, or what another command pipes in as `-`, which has no name.
    pub fn read(cx: &Context, path: &str) -> Result<Self> {
        let bytes = read(cx, path)?;
        let name = Path::new(path).file_name().filter(|_| path != "-").and_then(|name| name.to_str());
        Ok(Self { kind: media_type(path, &bytes), name: name.map(String::from), bytes })
    }
}

pub fn read(cx: &Context, path: &str) -> Result<Vec<u8>> {
    match path {
        "-" if cx.terminals.stdin => {
            Err(Failure::usage("- reads what another command pipes in, and nothing is piped."))
        }
        "-" => cx.read_stdin(),
        path => fs::read(path)
            .map_err(|error| Failure::usage(format!("Couldn't read {}. {}.", clean(path), cause(&error)))),
    }
}

/// Text in UTF-8 and without the mark before it, which Windows PowerShell writes in UTF-8 or UTF-16.
pub fn unmarked(bytes: Vec<u8>) -> Vec<u8> {
    let wide = |read: fn([u8; 2]) -> u16| {
        let (pairs, rest) = bytes[2..].as_chunks::<2>();
        let units: Vec<u16> = pairs.iter().copied().map(read).collect();
        String::from_utf16(&units).ok().filter(|_| rest.is_empty()).map(String::into_bytes)
    };
    match bytes.as_slice() {
        [0xef, 0xbb, 0xbf, text @ ..] => text.to_vec(),
        [0xff, 0xfe, ..] => wide(u16::from_le_bytes).unwrap_or(bytes),
        [0xfe, 0xff, ..] => wide(u16::from_be_bytes).unwrap_or(bytes),
        _ => bytes,
    }
}

/// What a file is: by its first bytes when they say it, and otherwise by its name. One that has the name of a kind
/// that says it in its first bytes, and does not, is not known.
fn media_type(path: &str, bytes: &[u8]) -> Option<&'static str> {
    let starts = |magic: &[u8]| bytes.starts_with(magic);
    let extension = Path::new(path).extension().and_then(|it| it.to_str()).map(str::to_ascii_lowercase);
    let by_name = || {
        Some(match extension.as_deref()? {
            "webp" => "image/webp",
            "tif" | "tiff" => "image/tiff",
            "mp4" => "video/mp4",
            "webm" => "audio/webm",
            "m4a" => "audio/mp4",
            "mp3" => "audio/mpeg",
            "ogg" | "oga" => "audio/ogg",
            "wav" => "audio/wav",
            "doc" => "application/msword",
            "docx" => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "xls" => "application/vnd.ms-excel",
            "xlsx" => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "ppt" => "application/vnd.ms-powerpoint",
            "pptx" => "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            "zip" => "application/zip",
            "json" => "application/json",
            "xml" => "application/xml",
            "csv" => "text/csv",
            "html" | "htm" => "text/html",
            "md" | "markdown" => "text/markdown",
            "txt" => "text/plain",
            _ => return None,
        })
    };
    match () {
        () if starts(b"%PDF-") => Some("application/pdf"),
        () if starts(b"\x89PNG\r\n\x1a\n") => Some("image/png"),
        () if starts(b"\xff\xd8\xff") => Some("image/jpeg"),
        () => by_name(),
    }
}

struct Embedding<'a> {
    cx: &'a Context,
    schemas: &'a Map<String, Value>,
    /// Where each file goes, as a JSON Pointer, and its bytes in base64.
    found: Vec<(String, String)>,
}

impl<'a> Embedding<'a> {
    fn within(&self, holders: &[&'a Value], find: impl Fn(&'a Value) -> &'a Value) -> Vec<&'a Value> {
        let inner = holders.iter().map(|holder| find(holder)).filter(|schema| !schema.is_null());
        inner.flat_map(|schema| catalog::ways(schema, self.schemas)).collect()
    }

    fn walk(&mut self, value: &mut Value, holders: &[&'a Value], at: &str) -> Result<()> {
        match value {
            Value::Array(items) => {
                let inner = self.within(holders, |holder| &holder["items"]);
                items
                    .iter_mut()
                    .enumerate()
                    .try_for_each(|(index, item)| self.walk(item, &inner, &format!("{at}/{index}")))
            }
            Value::Object(fields) => {
                let names: Vec<String> = fields.keys().cloned().collect();
                names.iter().try_for_each(|name| {
                    let inner = self.within(holders, |holder| &holder["properties"][name.as_str()]);
                    let at = format!("{at}/{}", name.replace('~', "~0").replace('/', "~1"));
                    let path =
                        fields[name].as_str().and_then(|text| text.strip_prefix('@')).map(String::from);
                    let takes_bytes = inner.iter().any(|way| way["contentEncoding"] == "base64");
                    match path.filter(|_| takes_bytes) {
                        Some(path) => self.embed(fields, holders, &inner, &path, at),
                        None => self.walk(&mut fields[name], &inner, &at),
                    }
                })
            }
            _ => Ok(()),
        }
    }

    /// Read a file, say what it is in the fields beside its bytes, and keep them for the request.
    fn embed(
        &mut self,
        fields: &mut Map<String, Value>,
        holders: &[&'a Value],
        takes: &[&Value],
        path: &str,
        at: String,
    ) -> Result<()> {
        let file = File::read(self.cx, path)?;
        let named = clean(file.name.as_deref().unwrap_or("What is piped in"));
        let text = BASE64.encode(&file.bytes);
        if file.bytes.is_empty() {
            return Err(Failure::usage(format!("{named} is empty.")));
        }
        let most = takes.iter().map(|way| way["maxLength"].as_u64()).max().flatten();
        if let Some(most) = most.filter(|most| text.len() as u64 > *most) {
            let megabytes = |bytes: u64| format!("{:.1}", bytes as f64 / (1 << 20) as f64);
            let (own, most) = (megabytes(file.bytes.len() as u64), megabytes(most / 4 * 3));
            return Err(Failure::usage(format!("{named} is {own} MiB, and this takes {most} MiB at most.")));
        }
        let kind = file.kind.map(String::from);
        for (name, said) in
            [("mediaType", &kind), ("contentType", &kind), ("name", &file.name), ("fileName", &file.name)]
        {
            let declared = self.within(holders, |holder| &holder["properties"][name]);
            let accepted = declared.iter().flat_map(|way| catalog::listed(way)).filter_map(Value::as_str);
            let accepted: Vec<&str> = accepted.collect();
            match said {
                _ if declared.is_empty() || fields.contains_key(name) => {}
                Some(said) if accepted.is_empty() || accepted.contains(&said.as_str()) => {
                    fields.insert(name.into(), json!(said));
                }
                None if accepted.is_empty() => {}
                said => {
                    return Err(Failure::usage(format!("This doesn't take {named}."))
                        .row("Type", said.as_deref().unwrap_or("not known, by its name or by what it holds"))
                        .row("Takes", some(&accepted, 12))
                        .data("acceptedValues", json!(accepted)));
                }
            }
        }
        self.found.push((at, text));
        Ok(())
    }
}

/// The input as it is sent, with the bytes of each file it names. In `input` stay their paths, and what was filled
/// in beside them: that is what a person is shown.
pub fn embed(cx: &Context, command: &Command, input: &mut Input) -> Result<Input> {
    let schemas = catalog::reached(&command.input_schema);
    let mut embedding = Embedding { cx, schemas: &schemas, found: vec![] };
    let holders = catalog::ways(&command.input_schema, &schemas);
    let mut shown = Value::Object(std::mem::take(input));
    let walked = embedding.walk(&mut shown, &holders, "");
    let mut sent = shown.clone();
    for (at, text) in embedding.found {
        *sent.pointer_mut(&at).expect("where it was found") = json!(text);
    }
    let fields = |value: Value| if let Value::Object(fields) = value { fields } else { Map::new() };
    *input = fields(shown);
    walked.map(|()| fields(sent))
}
