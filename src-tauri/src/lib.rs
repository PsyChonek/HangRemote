mod api;
mod logger;
mod migration;
mod models;
mod plugins;
mod secrets;

use logger::LogState;

#[tauri::command]
fn get_logs(log_state: tauri::State<'_, LogState>) -> Vec<models::LogEntry> {
    log_state.0.lock().map(|l| l.clone()).unwrap_or_default()
}

#[tauri::command]
fn add_log(log_state: tauri::State<'_, LogState>, level: String, source: String, message: String) {
    log_state.add(&level, &source, &message);
}

#[tauri::command]
fn clear_logs(log_state: tauri::State<'_, LogState>) {
    if let Ok(mut logs) = log_state.0.lock() {
        logs.clear();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let context = tauri::generate_context!();
    let version = context.package_info().version.to_string();
    let log = LogState::new();
    for message in migration::move_old_data(&context.config().identifier) {
        log.error("migration", &message);
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        // MCP server for AI agents, off until the user enables it in Settings. The tools are
        // registered from the webview (src/composables/useAgentBridge.ts).
        .plugin(
            tauri_plugin_agent_bridge::Builder::new("hangremote")
                .default_port(47822)
                .build(),
        )
        .manage(log)
        .manage(plugins::PluginState::default())
        .manage(api::HttpState::new(&version))
        .invoke_handler(tauri::generate_handler![
            get_logs,
            add_log,
            clear_logs,
            plugins::list_plugins,
            plugins::install_plugin,
            plugins::remove_plugin,
            plugins::open_plugin_folder,
            api::api_request,
            secrets::has_secret,
            secrets::set_secret,
            secrets::delete_secret,
            api::check_for_update,
        ])
        .run(context)
        .expect("error while running tauri application");
}
