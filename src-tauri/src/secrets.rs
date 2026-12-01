//! API keys in the OS credential store. Each key is bound to the origin of the environment
//! it was entered for, so a plugin file that later points the same environment id at another
//! host does not receive it.

use crate::plugins::{Environment, Plugin, PluginState};

const KEYRING_SERVICE: &str = "HangRemote";

pub fn origin(url: &str) -> Result<String, String> {
    reqwest::Url::parse(url)
        .map(|u| u.origin().ascii_serialization())
        .map_err(|e| format!("invalid URL '{url}': {e}"))
}

pub fn account(plugin_id: &str, env_id: &str, base_url: &str) -> Result<String, String> {
    Ok(format!("{plugin_id}/{env_id}@{}", origin(base_url)?))
}

fn entry(plugin: &Plugin, env: &Environment) -> Result<keyring::Entry, String> {
    keyring::Entry::new(
        KEYRING_SERVICE,
        &account(&plugin.id, &env.id, &env.base_url)?,
    )
    .map_err(|e| e.to_string())
}

pub fn read(plugin: &Plugin, env: &Environment) -> Option<String> {
    entry(plugin, env).ok()?.get_password().ok()
}

fn delete(plugin: &Plugin, env: &Environment) -> Result<(), String> {
    match entry(plugin, env)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// Removes every stored key of a plugin. Best effort: a missing entry is not an error.
pub fn delete_all(plugin: &Plugin) {
    for env in &plugin.environments {
        let _ = delete(plugin, env);
    }
}

/// Removes keys of environments that disappeared or moved to another origin.
pub fn delete_stale(old: &Plugin, new: &Plugin) {
    for env in &old.environments {
        let kept = new
            .environments
            .iter()
            .any(|n| n.id == env.id && origin(&n.base_url).ok() == origin(&env.base_url).ok());
        if !kept {
            let _ = delete(old, env);
        }
    }
}

fn resolve(
    state: &PluginState,
    plugin_id: &str,
    env_id: &str,
) -> Result<(Plugin, Environment), String> {
    let plugin = state
        .find(plugin_id)
        .ok_or_else(|| format!("plugin '{plugin_id}' is not loaded"))?;
    let env = plugin
        .environments
        .iter()
        .find(|e| e.id == env_id)
        .cloned()
        .ok_or_else(|| format!("environment '{env_id}' not found in plugin '{plugin_id}'"))?;
    Ok((plugin, env))
}

#[tauri::command]
pub fn has_secret(state: tauri::State<'_, PluginState>, plugin_id: String, env_id: String) -> bool {
    resolve(&state, &plugin_id, &env_id)
        .map(|(plugin, env)| read(&plugin, &env).is_some())
        .unwrap_or(false)
}

#[tauri::command]
pub fn set_secret(
    state: tauri::State<'_, PluginState>,
    plugin_id: String,
    env_id: String,
    value: String,
) -> Result<(), String> {
    let (plugin, env) = resolve(&state, &plugin_id, &env_id)?;
    entry(&plugin, &env)?
        .set_password(&value)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_secret(
    state: tauri::State<'_, PluginState>,
    plugin_id: String,
    env_id: String,
) -> Result<(), String> {
    let (plugin, env) = resolve(&state, &plugin_id, &env_id)?;
    delete(&plugin, &env)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn account_is_bound_to_origin() {
        assert_eq!(
            account("acme", "prod", "https://api.example.com/api/v1").unwrap(),
            "acme/prod@https://api.example.com"
        );
        assert_ne!(
            account("acme", "prod", "https://api.example.com/v1").unwrap(),
            account("acme", "prod", "https://evil.example.net/v1").unwrap()
        );
        assert_ne!(
            account("acme", "prod", "https://api.example.com").unwrap(),
            account("acme", "prod", "http://api.example.com").unwrap()
        );
        assert!(account("acme", "prod", "not a url").is_err());
    }
}
