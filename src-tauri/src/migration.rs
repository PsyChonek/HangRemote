//! Versions up to 1.1.0 used the identifier `com.vazac.hangremote`, which names the data folders.
//! Moves them to the current identifier once, before anything opens them.

use std::path::Path;

const OLD_IDENTIFIER: &str = "com.vazac.hangremote";

/// Renames `<base>/<old>` to `<base>/<new>`. Never touches an existing new folder.
fn move_folder(base: &Path, old: &str, new: &str) -> std::io::Result<bool> {
    let (from, to) = (base.join(old), base.join(new));
    if !from.is_dir() || to.exists() {
        return Ok(false);
    }
    std::fs::rename(from, to)?;
    Ok(true)
}

/// Returns a message for each folder that could not be moved. Its data stays in the old folder.
pub fn move_old_data(identifier: &str) -> Vec<String> {
    // Only Windows builds were released under the old identifier.
    if !cfg!(windows) {
        return Vec::new();
    }
    ["APPDATA", "LOCALAPPDATA"]
        .iter()
        .filter_map(std::env::var_os)
        .filter_map(|base| {
            let base = Path::new(&base);
            move_folder(base, OLD_IDENTIFIER, identifier)
                .err()
                .map(|e| {
                    let old = base.join(OLD_IDENTIFIER);
                    format!("could not move {} to {identifier}: {e}", old.display())
                })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;

    fn temp_base(name: &str) -> PathBuf {
        let base = std::env::temp_dir().join(format!("hangremote-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&base).unwrap();
        base
    }

    #[test]
    fn moves_the_old_folder_once() {
        let base = temp_base("move");
        fs::create_dir_all(base.join("old/plugins")).unwrap();
        fs::write(base.join("old/plugins/acme.json"), "{}").unwrap();

        assert!(move_folder(&base, "old", "new").unwrap());
        assert!(base.join("new/plugins/acme.json").is_file());
        assert!(!base.join("old").exists());
        assert!(!move_folder(&base, "old", "new").unwrap());
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn keeps_an_existing_new_folder() {
        let base = temp_base("keep");
        fs::create_dir_all(base.join("old")).unwrap();
        fs::create_dir_all(base.join("new")).unwrap();
        fs::write(base.join("new/current.json"), "{}").unwrap();

        assert!(!move_folder(&base, "old", "new").unwrap());
        assert!(base.join("new/current.json").is_file());
        assert!(base.join("old").is_dir());
        fs::remove_dir_all(base).unwrap();
    }
}
