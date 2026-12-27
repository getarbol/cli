//! A moment as people type it: an instant, a day, an hour of the clinic's, or how far it is from now.

use jiff::{SignedDuration, Timestamp, ToSpan, Zoned, civil, tz::TimeZone};

/// What a field that takes a time says it is: an instant, a day, or either.
pub const FORMATS: [&str; 3] = ["date-time", "date", "moment"];

/// What help says of every option that takes a time.
pub const FORMS: &str = "A time is 2026-12-23T08:00:00-05:00, 2026-12-23T08:00, 2026-12-23, now, today or tomorrow. 7d is the day \
     7 days ago, +7d the day in 7 days, and 24h is 24 hours ago. Without an offset it is the organization's hour. A \
     day starts at midnight, and where something ends on a day, it takes all of it";

/// Whether a field says when something ends: the day it names is still part of it.
pub fn is_end(name: &str, flag: &str) -> bool {
    flag == "until"
        || ["endsAt", "EndsAt", "EndAt", "endAt", "expiresAt"].iter().any(|end| name.ends_with(end))
}

/// How far something is, back in time unless it says otherwise, and in which unit: `7d`, `+2h`.
fn distance(text: &str) -> Option<(i64, char)> {
    let (sign, rest) = match text.as_bytes().first()? {
        b'+' => (1, &text[1..]),
        b'-' => (-1, &text[1..]),
        _ => (-1, text),
    };
    let unit = rest.chars().last().filter(|unit| "mhdw".contains(*unit))?;
    let amount = rest[..rest.len() - 1].parse::<i64>().ok().filter(|amount| (0..=36_500).contains(amount))?;
    Some((sign * amount, unit))
}

/// A time as the API takes it, in an option whose format is one of `FORMATS`. What is not a time stays as it was
/// typed, for the schema to refuse. `None` says that it depends on a time zone nobody knows here.
///
/// `whole_day` is for an end (`is_end`): a day there is all of that day, so it ends when the next one starts. Where
/// the API takes a day (`date`, `moment`) it stays one, and the API counts all of it.
pub fn read(
    text: &str,
    format: &str,
    whole_day: bool,
    zone: Option<&TimeZone>,
    now: Timestamp,
) -> Option<String> {
    let only_day = format == "date";
    let takes_day = format != "date-time";
    let day_written = |zoned: Zoned| zoned.strftime("%Y-%m-%d").to_string();
    let written = |zoned: Zoned| match only_day {
        true => day_written(zoned),
        false => zoned.strftime("%Y-%m-%dT%H:%M:%S%:z").to_string(),
    };
    let away = match (text, distance(text)) {
        ("yesterday", _) => Some(-1),
        ("today", _) => Some(0),
        ("tomorrow", _) => Some(1),
        (_, Some((days, 'd'))) => Some(days),
        (_, Some((weeks, 'w'))) => Some(weeks * 7),
        _ => None,
    };
    let day = match away {
        Some(days) => now.to_zoned(zone?.clone()).date().checked_add(days.days()).ok(),
        None => text.parse::<civil::Date>().ok().filter(|_| text.len() == 10),
    };
    if let Some(day) = day {
        // A day the API takes as a day needs no time zone.
        if takes_day {
            return day.to_zoned(TimeZone::UTC).ok().map(day_written);
        }
        let day = if whole_day { day.tomorrow().ok()? } else { day };
        return day.to_zoned(zone?.clone()).ok().map(written);
    }
    if text == "now" && !only_day {
        return Some(written(now.to_zoned(zone.cloned().unwrap_or(TimeZone::UTC))));
    }
    if let Some((amount, unit)) = distance(text) {
        // An hour is as far from now in every time zone; which day it falls on is not.
        let zone = if only_day { zone?.clone() } else { zone.cloned().unwrap_or(TimeZone::UTC) };
        let far = SignedDuration::from_mins(if unit == 'h' { amount * 60 } else { amount });
        return now.to_zoned(zone).checked_add(far).ok().map(written).or_else(|| Some(text.into()));
    }
    let has_offset = text.parse::<Timestamp>().is_ok();
    let civil = text.parse::<civil::DateTime>().ok().filter(|_| !only_day && !has_offset);
    match civil {
        Some(civil) => civil.to_zoned(zone?.clone()).ok().map(written),
        None => Some(text.into()),
    }
}

fn is_day(text: &str) -> bool {
    text.len() == 10 && text.parse::<civil::Date>().is_ok()
}

/// Whether a text is a day or an instant.
pub fn is_moment(text: &str) -> bool {
    is_day(text) || text.parse::<Timestamp>().is_ok()
}

/// Whether a range ends before it starts, or has nothing in it. Of a day and an instant only the API can say.
pub fn is_empty_range(since: &str, until: &str) -> bool {
    match (since.parse::<Timestamp>(), until.parse::<Timestamp>()) {
        (Ok(since), Ok(until)) => since >= until,
        // Days are written so that their order is their text's, and the last one counts.
        _ => is_day(since) && is_day(until) && since > until,
    }
}

/// `30s`, `5m`, `1h`, or seconds.
pub fn duration(text: &str) -> Result<std::time::Duration, String> {
    let (digits, seconds) = match text.as_bytes().last() {
        Some(b's') => (&text[..text.len() - 1], 1),
        Some(b'm') => (&text[..text.len() - 1], 60),
        Some(b'h') => (&text[..text.len() - 1], 3_600),
        _ => (text, 1),
    };
    let amount = digits.parse::<u64>().ok().map(|amount| amount.saturating_mul(seconds));
    let amount = amount.filter(|seconds| (1..=3_600).contains(seconds));
    amount.map(std::time::Duration::from_secs).ok_or_else(|| "from 1s to 1h, such as 30s or 5m".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn said(text: &str, format: &str, zone: Option<&str>) -> Option<String> {
        let zone = zone.map(|name| TimeZone::get(name).unwrap());
        // 23:30 of the 22nd in Bogotá is already the 23rd in UTC.
        read(text, format, false, zone.as_ref(), "2026-12-23T04:30:00Z".parse().unwrap())
    }

    #[test]
    fn a_day_is_the_organizations_and_not_this_machines() {
        let bogota = Some("America/Bogota");
        for (typed, instant) in [
            ("today", "2026-12-22T00:00:00-05:00"),
            ("tomorrow", "2026-12-23T00:00:00-05:00"),
            ("yesterday", "2026-12-21T00:00:00-05:00"),
            ("2026-12-24", "2026-12-24T00:00:00-05:00"),
            ("2026-12-24T08:30", "2026-12-24T08:30:00-05:00"),
            ("2026-12-24 08:30", "2026-12-24T08:30:00-05:00"),
            ("now", "2026-12-22T23:30:00-05:00"),
            ("7d", "2026-12-15T00:00:00-05:00"),
            ("+1w", "2026-12-29T00:00:00-05:00"),
            ("24h", "2026-12-21T23:30:00-05:00"),
            ("+2h", "2026-12-23T01:30:00-05:00"),
            ("30m", "2026-12-22T23:00:00-05:00"),
        ] {
            assert_eq!(said(typed, "date-time", bogota).as_deref(), Some(instant), "{typed}");
        }
        for (typed, day) in [("today", "2026-12-22"), ("+1w", "2026-12-29"), ("2026-12-24", "2026-12-24")] {
            assert_eq!(said(typed, "date", bogota).as_deref(), Some(day), "{typed}");
            assert_eq!(said(typed, "moment", bogota).as_deref(), Some(day), "{typed}");
        }
        // What takes a day or an instant gets an hour as one.
        for (typed, instant) in
            [("24h", "2026-12-21T23:30:00-05:00"), ("2026-12-24T08:30", "2026-12-24T08:30:00-05:00")]
        {
            assert_eq!(said(typed, "moment", bogota).as_deref(), Some(instant), "{typed}");
        }
    }

    #[test]
    fn a_range_takes_all_of_its_last_day() {
        let zone = TimeZone::get("America/Bogota").unwrap();
        let until = |text: &str, format: &str| {
            read(text, format, true, Some(&zone), "2026-12-23T04:30:00Z".parse().unwrap()).unwrap()
        };
        assert_eq!(until("today", "date-time"), "2026-12-23T00:00:00-05:00");
        assert_eq!(until("2026-12-24", "date-time"), "2026-12-25T00:00:00-05:00");
        assert_eq!(until("+7d", "date-time"), "2026-12-30T00:00:00-05:00");
        // An hour is that hour, and where the API takes a day it already counts it.
        assert_eq!(until("2026-12-24T18:00", "date-time"), "2026-12-24T18:00:00-05:00");
        assert_eq!(until("+2h", "date-time"), "2026-12-23T01:30:00-05:00");
        assert_eq!(until("2026-12-24", "date"), "2026-12-24");
        assert_eq!(until("2026-12-24", "moment"), "2026-12-24");
        assert!(is_empty_range("2026-12-23T00:00:00-05:00", "2026-12-16T00:00:00-05:00"));
        assert!(!is_empty_range("2026-12-23T00:00:00-05:00", "2026-12-23T05:30:00Z"));
        assert!(is_empty_range("2026-12-24", "2026-12-23") && !is_empty_range("2026-12-23", "2026-12-23"));
        // The rest of a day is not nothing.
        assert!(!is_empty_range("2026-12-23T08:00:00-05:00", "2026-12-23"));
    }

    #[test]
    fn an_exact_instant_stays_as_it_is_and_nothing_is_guessed() {
        for exact in ["2026-12-24T08:30:00-05:00", "2026-12-24T13:30:00Z", "someday", "", "7x", "+d"] {
            assert_eq!(said(exact, "date-time", None).as_deref(), Some(exact), "{exact}");
        }
        assert_eq!(said("1h", "date-time", None).as_deref(), Some("2026-12-23T03:30:00+00:00"));
        for (typed, format) in [
            ("today", "date-time"),
            ("7d", "date-time"),
            ("2026-12-24", "date-time"),
            ("1d", "date"),
            ("1d", "moment"),
            ("2026-12-24T08:30", "moment"),
        ] {
            assert_eq!(said(typed, format, None), None, "{typed}");
        }
        assert_eq!(said("2026-12-24", "moment", None).as_deref(), Some("2026-12-24"));
    }

    #[test]
    fn a_wait_is_said_in_any_unit() {
        let seconds = |text: &str| duration(text).map(|wait| wait.as_secs()).ok();
        assert_eq!(["45", "30s", "5m", "1h"].map(seconds), [Some(45), Some(30), Some(300), Some(3_600)]);
        assert_eq!(["0", "2h", "", "s", "-1", "1.5"].map(seconds), [None; 6]);
    }
}
