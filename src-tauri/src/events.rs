use crate::config::config_path;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

/// A meeting or deadline the user typed into the widget. Times are local and stored as the
/// strings the date/time inputs produce, so no time zone handling is needed anywhere.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    pub id: String,
    /// "meeting" or "deadline".
    pub kind: String,
    pub title: String,
    /// "YYYY-MM-DD".
    pub date: String,
    /// "HH:MM"; meetings only.
    pub time: Option<String>,
}

fn events_path() -> PathBuf {
    config_path().with_file_name("events.json")
}

fn load_from(path: &Path) -> Result<Vec<Event>, String> {
    if !path.exists() {
        return Ok(Vec::new());
    }
    let text = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
    serde_json::from_str(&text).map_err(|e| format!("Fel i {}: {e}", path.display()))
}

fn save_to(path: &Path, events: &[Event]) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(events).map_err(|e| e.to_string())?;
    std::fs::write(path, json).map_err(|e| e.to_string())
}

pub fn load() -> Result<Vec<Event>, String> {
    load_from(&events_path())
}

pub fn save(events: &[Event]) -> Result<(), String> {
    save_to(&events_path(), events)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn load_from_missing_file_is_empty() {
        let path = std::env::temp_dir().join("dev-dashboard-test-missing").join("events.json");
        assert_eq!(load_from(&path), Ok(Vec::new()));
    }

    #[test]
    fn save_to_then_load_from_round_trips() {
        let path = std::env::temp_dir().join("dev-dashboard-test-roundtrip").join("events.json");
        let events = vec![Event {
            id: "1".into(),
            kind: "meeting".into(),
            title: "Handledarmöte".into(),
            date: "2026-12-11".into(),
            time: Some("09:30".into()),
        }];
        save_to(&path, &events).unwrap();
        assert_eq!(load_from(&path), Ok(events));
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }
}
