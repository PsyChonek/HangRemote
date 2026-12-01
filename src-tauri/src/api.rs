//! HTTP access to plugin environments. Requests go through Rust so the webview never
//! sees API keys and can only reach hosts that an installed plugin declares.

use crate::logger::LogState;
use crate::plugins::{Plugin, PluginState};
use crate::secrets;
use serde::{Deserialize, Serialize};
use std::time::Duration;

const RELEASES_URL: &str = "https://api.github.com/repos/PsyChonek/HangRemote/releases/latest";

pub struct HttpState(pub reqwest::Client);

impl HttpState {
    pub fn new(version: &str) -> Self {
        let client = reqwest::Client::builder()
            .user_agent(format!("HangRemote/{version}"))
            .timeout(Duration::from_secs(30))
            .redirect(same_origin_redirects())
            .build()
            .expect("failed to build HTTP client");
        Self(client)
    }
}

/// Follows redirects only within the original origin, so API keys never travel to another host.
fn same_origin_redirects() -> reqwest::redirect::Policy {
    reqwest::redirect::Policy::custom(|attempt| {
        let same_origin = attempt
            .previous()
            .first()
            .is_some_and(|first| first.origin() == attempt.url().origin());
        if attempt.previous().len() >= 5 {
            attempt.error("too many redirects")
        } else if same_origin {
            attempt.follow()
        } else {
            attempt.stop()
        }
    })
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiReply {
    pub status: u16,
    pub content_type: String,
    pub body: String,
}

/// Only plain absolute paths are allowed, so a request can never leave the environment host.
pub fn is_safe_path(path: &str) -> bool {
    path.starts_with('/')
        && !path.starts_with("//")
        && !path.contains("://")
        && !path.contains('\\')
        && !path.chars().any(|c| c.is_whitespace() || c.is_control())
}

fn find_environment<'a>(
    plugin: &'a Plugin,
    env_id: &str,
) -> Result<&'a crate::plugins::Environment, String> {
    plugin
        .environments
        .iter()
        .find(|e| e.id == env_id)
        .ok_or_else(|| format!("environment '{env_id}' not found in plugin '{}'", plugin.id))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiRequest {
    plugin_id: String,
    env_id: String,
    method: String,
    path: String,
    body: Option<String>,
}

#[tauri::command]
pub async fn api_request(
    http: tauri::State<'_, HttpState>,
    plugins: tauri::State<'_, PluginState>,
    log: tauri::State<'_, LogState>,
    request: ApiRequest,
) -> Result<ApiReply, String> {
    let ApiRequest {
        plugin_id,
        env_id,
        method,
        path,
        body,
    } = request;
    if !is_safe_path(&path) {
        return Err(format!("invalid request path '{path}'"));
    }
    let method = match method.as_str() {
        "GET" => reqwest::Method::GET,
        "POST" => reqwest::Method::POST,
        "PUT" => reqwest::Method::PUT,
        "DELETE" => reqwest::Method::DELETE,
        other => return Err(format!("unsupported method '{other}'")),
    };

    let plugin = plugins
        .find(&plugin_id)
        .ok_or_else(|| format!("plugin '{plugin_id}' is not loaded"))?;
    let env = find_environment(&plugin, &env_id)?;
    let url = format!("{}{}", env.base_url, path);

    let mut builder = http
        .0
        .request(method.clone(), &url)
        .header("Content-Type", "application/json")
        .header("Accept", "application/json");
    for (name, value) in &plugin.headers {
        builder = builder.header(name, value);
    }
    if let Some(auth) = &plugin.auth {
        if let Some(secret) = secrets::read(&plugin, env) {
            let prefix = auth.prefix.as_deref().unwrap_or("");
            builder = builder.header(&auth.header, format!("{prefix}{secret}"));
        }
    }
    if let Some(body) = body {
        builder = builder.body(body);
    }

    let response = builder.send().await.map_err(|e| {
        let message = format!("{method} {path} failed: {e}");
        log.error("API", &message);
        message
    })?;
    let status = response.status().as_u16();
    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    let body = response.text().await.map_err(|e| e.to_string())?;
    log.info("API", &format!("{method} {path} -> {status}"));

    Ok(ApiReply {
        status,
        content_type,
        body,
    })
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current: String,
    pub latest: String,
    pub url: String,
    pub available: bool,
}

fn parse_version(value: &str) -> Option<(u64, u64, u64)> {
    let mut parts = value.trim().trim_start_matches('v').split('.');
    let major = parts.next()?.parse().ok()?;
    let minor = parts.next()?.parse().ok()?;
    let patch = parts.next()?.split(['-', '+']).next()?.parse().ok()?;
    Some((major, minor, patch))
}

pub fn is_newer(latest: &str, current: &str) -> bool {
    match (parse_version(latest), parse_version(current)) {
        (Some(l), Some(c)) => l > c,
        _ => false,
    }
}

#[tauri::command]
pub async fn check_for_update(
    app: tauri::AppHandle,
    http: tauri::State<'_, HttpState>,
) -> Result<UpdateInfo, String> {
    let current = app.package_info().version.to_string();
    let release: serde_json::Value = http
        .0
        .get(RELEASES_URL)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    let latest = release["tag_name"]
        .as_str()
        .unwrap_or_default()
        .trim_start_matches('v')
        .to_string();
    let url = release["html_url"].as_str().unwrap_or_default().to_string();
    Ok(UpdateInfo {
        available: is_newer(&latest, &current),
        current,
        latest,
        url,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn safe_paths() {
        assert!(is_safe_path("/recurringJob"));
        assert!(is_safe_path("/recurringJob/12/trigger"));
        assert!(!is_safe_path("recurringJob"));
        assert!(!is_safe_path("//evil.example.com/x"));
        assert!(!is_safe_path("/redirect?to=https://evil.example.com"));
        assert!(!is_safe_path("/a\\b"));
        assert!(!is_safe_path("/a b"));
    }

    #[test]
    fn version_comparison() {
        assert!(is_newer("v1.2.0", "1.1.9"));
        assert!(is_newer("2.0.0", "1.99.99"));
        assert!(!is_newer("1.0.5", "1.0.5"));
        assert!(!is_newer("1.0.4", "1.0.5"));
        assert!(!is_newer("garbage", "1.0.5"));
        assert!(is_newer("1.0.6-beta", "1.0.5"));
    }
}
