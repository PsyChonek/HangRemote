//! Connection plugins: JSON files in `<app data>/plugins/*.json` that describe
//! which job scheduler APIs the app can talk to.

use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

const COLORS: &[&str] = &["gray", "blue", "green", "amber", "red", "purple"];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Plugin {
    /// Accepted so editors can point at the JSON schema; not used by the app.
    #[serde(rename = "$schema", default, skip_serializing)]
    #[allow(dead_code)]
    pub schema: Option<String>,
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    /// Path (relative to the environment base URL) that lists the metadata keys jobs accept.
    #[serde(default)]
    pub metadata_options_path: Option<String>,
    /// Optional API key header. The value is kept in the OS credential store, never in the file.
    #[serde(default)]
    pub auth: Option<AuthConfig>,
    /// Extra non-secret headers sent with every request.
    #[serde(default)]
    pub headers: BTreeMap<String, String>,
    pub environments: Vec<Environment>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AuthConfig {
    pub header: String,
    /// Prepended to the stored secret, for example "Bearer ".
    #[serde(default)]
    pub prefix: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Environment {
    pub id: String,
    pub name: String,
    pub base_url: String,
    #[serde(default)]
    pub color: Option<String>,
    /// Production environments get extra confirmations in the UI.
    #[serde(default)]
    pub production: bool,
    #[serde(default)]
    pub dashboard_url: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginEntry {
    pub file: String,
    pub plugin: Option<Plugin>,
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginsInfo {
    pub dir: String,
    pub entries: Vec<PluginEntry>,
}

#[derive(Default)]
pub struct PluginState(pub Mutex<Vec<Plugin>>);

impl PluginState {
    pub fn find(&self, plugin_id: &str) -> Option<Plugin> {
        self.0
            .lock()
            .ok()?
            .iter()
            .find(|p| p.id == plugin_id)
            .cloned()
    }
}

fn is_slug(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 64
        && value
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        && !value.starts_with('-')
}

fn is_http_url(value: &str) -> bool {
    (value.starts_with("https://") || value.starts_with("http://")) && value.len() > 8
}

fn is_header_name(value: &str) -> bool {
    reqwest::header::HeaderName::from_bytes(value.as_bytes()).is_ok()
}

/// Parses and validates a plugin manifest. Trailing slashes are removed from URLs.
pub fn parse_plugin(content: &str) -> Result<Plugin, String> {
    let mut plugin: Plugin = serde_json::from_str(content).map_err(|e| e.to_string())?;

    if !is_slug(&plugin.id) {
        return Err(format!(
            "id '{}' must use lowercase letters, digits and hyphens",
            plugin.id
        ));
    }
    if plugin.name.trim().is_empty() {
        return Err("name must not be empty".into());
    }
    if plugin.environments.is_empty() {
        return Err("at least one environment is required".into());
    }
    if let Some(path) = &plugin.metadata_options_path {
        if !path.starts_with('/') {
            return Err("metadataOptionsPath must start with '/'".into());
        }
    }
    if let Some(auth) = &plugin.auth {
        if !is_header_name(&auth.header) {
            return Err(format!(
                "auth.header '{}' is not a valid header name",
                auth.header
            ));
        }
    }
    for name in plugin.headers.keys() {
        if !is_header_name(name) {
            return Err(format!("header '{name}' is not a valid header name"));
        }
    }

    let mut seen = HashSet::new();
    for env in &mut plugin.environments {
        if !is_slug(&env.id) {
            return Err(format!(
                "environment id '{}' must use lowercase letters, digits and hyphens",
                env.id
            ));
        }
        if !seen.insert(env.id.clone()) {
            return Err(format!("environment id '{}' is used twice", env.id));
        }
        if !is_http_url(&env.base_url) {
            return Err(format!(
                "environment '{}': baseUrl must start with http:// or https://",
                env.id
            ));
        }
        env.base_url = env.base_url.trim_end_matches('/').to_string();
        if let Some(url) = &env.dashboard_url {
            if !is_http_url(url) {
                return Err(format!(
                    "environment '{}': dashboardUrl must start with http:// or https://",
                    env.id
                ));
            }
        }
        if let Some(color) = &env.color {
            if !COLORS.contains(&color.as_str()) {
                return Err(format!(
                    "environment '{}': color must be one of {}",
                    env.id,
                    COLORS.join(", ")
                ));
            }
        }
    }

    Ok(plugin)
}

pub fn plugin_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("plugins");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn json_files(dir: &Path) -> Result<Vec<PathBuf>, String> {
    let mut files: Vec<PathBuf> = fs::read_dir(dir)
        .map_err(|e| e.to_string())?
        .filter_map(|entry| entry.ok().map(|e| e.path()))
        .filter(|p| {
            p.extension()
                .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
        })
        .collect();
    files.sort();
    Ok(files)
}

/// Loads every plugin file in `dir`. Invalid files are reported, not skipped silently.
pub fn load_entries(dir: &Path) -> Result<Vec<PluginEntry>, String> {
    let mut ids = HashSet::new();
    let mut entries = Vec::new();
    for path in json_files(dir)? {
        let file = path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();
        let result = fs::read_to_string(&path)
            .map_err(|e| e.to_string())
            .and_then(|content| parse_plugin(&content))
            .and_then(|plugin| {
                if ids.insert(plugin.id.clone()) {
                    Ok(plugin)
                } else {
                    Err(format!(
                        "plugin id '{}' is already used by another file",
                        plugin.id
                    ))
                }
            });
        entries.push(match result {
            Ok(plugin) => PluginEntry {
                file,
                plugin: Some(plugin),
                error: None,
            },
            Err(error) => PluginEntry {
                file,
                plugin: None,
                error: Some(error),
            },
        });
    }
    Ok(entries)
}

#[tauri::command]
pub fn list_plugins(
    app: AppHandle,
    state: tauri::State<'_, PluginState>,
) -> Result<PluginsInfo, String> {
    let dir = plugin_dir(&app)?;
    let entries = load_entries(&dir)?;
    if let Ok(mut loaded) = state.0.lock() {
        *loaded = entries.iter().filter_map(|e| e.plugin.clone()).collect();
    }
    Ok(PluginsInfo {
        dir: dir.to_string_lossy().to_string(),
        entries,
    })
}

/// Validates the manifest and saves it as `<id>.json`, replacing any file with the same plugin id.
#[tauri::command]
pub fn install_plugin(
    app: AppHandle,
    state: tauri::State<'_, PluginState>,
    content: String,
) -> Result<String, String> {
    let plugin = parse_plugin(&content)?;
    let dir = plugin_dir(&app)?;
    if let Some(old) = state.find(&plugin.id) {
        crate::secrets::delete_stale(&old, &plugin);
    }
    remove_plugin_files(&dir, &plugin.id)?;
    fs::write(dir.join(format!("{}.json", plugin.id)), content).map_err(|e| e.to_string())?;
    Ok(plugin.id)
}

#[tauri::command]
pub fn remove_plugin(
    app: AppHandle,
    state: tauri::State<'_, PluginState>,
    plugin_id: String,
) -> Result<(), String> {
    if let Some(plugin) = state.find(&plugin_id) {
        crate::secrets::delete_all(&plugin);
    }
    let dir = plugin_dir(&app)?;
    remove_plugin_files(&dir, &plugin_id)
}

fn remove_plugin_files(dir: &Path, plugin_id: &str) -> Result<(), String> {
    for path in json_files(dir)? {
        let matches = fs::read_to_string(&path)
            .ok()
            .and_then(|content| serde_json::from_str::<serde_json::Value>(&content).ok())
            .is_some_and(|value| value.get("id").and_then(|id| id.as_str()) == Some(plugin_id));
        if matches {
            fs::remove_file(&path).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn open_plugin_folder(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let dir = plugin_dir(&app)?;
    app.opener()
        .open_path(dir.to_string_lossy(), None::<&str>)
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    const VALID: &str = r#"{
        "$schema": "./plugin.schema.json",
        "id": "acme",
        "name": "Acme",
        "auth": { "header": "X-Api-Key" },
        "environments": [
            { "id": "test", "name": "Test", "baseUrl": "https://test.example.com/api/v1/", "color": "amber" },
            { "id": "prod", "name": "Prod", "baseUrl": "https://example.com/api/v1", "production": true }
        ]
    }"#;

    #[test]
    fn parses_valid_manifest_and_trims_trailing_slash() {
        let plugin = parse_plugin(VALID).unwrap();
        assert_eq!(plugin.id, "acme");
        assert_eq!(
            plugin.environments[0].base_url,
            "https://test.example.com/api/v1"
        );
        assert!(plugin.environments[1].production);
    }

    #[test]
    fn rejects_bad_id() {
        let err = parse_plugin(&VALID.replace("\"acme\"", "\"Acme Corp\"")).unwrap_err();
        assert!(err.contains("lowercase"));
    }

    #[test]
    fn rejects_non_http_base_url() {
        let err =
            parse_plugin(&VALID.replace("https://example.com", "file://example.com")).unwrap_err();
        assert!(err.contains("baseUrl"));
    }

    #[test]
    fn rejects_duplicate_environment_ids() {
        let err = parse_plugin(&VALID.replace("\"prod\"", "\"test\"")).unwrap_err();
        assert!(err.contains("twice"));
    }

    #[test]
    fn rejects_unknown_fields() {
        let err =
            parse_plugin(&VALID.replace("\"name\": \"Acme\"", "\"nmae\": \"Acme\"")).unwrap_err();
        assert!(err.contains("unknown field"));
    }

    #[test]
    fn rejects_unknown_color() {
        let err = parse_plugin(&VALID.replace("amber", "pink")).unwrap_err();
        assert!(err.contains("color"));
    }
}
