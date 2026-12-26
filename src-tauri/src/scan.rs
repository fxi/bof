// A complete photo group is the unit of selection. Never send a partial RAW +
// sidecar group to the UI, even when a directory spans multiple batches.
use crate::{session::Access, stamp, transfer};
use anyhow::{ensure, Context, Result};
use rusqlite::{Connection, OptionalExtension};
use serde_json::Value;
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
    time::Instant,
};

#[derive(serde::Serialize)]
pub struct Shot {
    key: String,
    path: String,
    id: u32,
    raw: bool,
    jpeg: Option<u32>,
    files: Vec<u32>,
    mtime: u64,
    picked: bool,
    meta: Option<Value>,
}

#[derive(PartialEq, Eq, PartialOrd, Ord, Copy, Clone)]
enum Kind {
    Raw,
    Jpeg,
    Image,
    Sidecar,
}
fn kind(path: &Path) -> Option<Kind> {
    match path.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "jpg" | "jpeg" => Some(Kind::Jpeg),
        "png" | "webp" | "avif" | "heic" | "heif" | "tiff" | "tif" | "bmp" => Some(Kind::Image),
        "xmp" | "aae" | "pp3" | "dop" | "cos" | "thm" => Some(Kind::Sidecar),
        "cr2" | "cr3" | "crw" | "dng" | "nef" | "nrw" | "arw" | "sr2" | "srf" | "raf" | "rw2"
        | "orf" | "pef" | "raw" | "rwl" | "iiq" | "3fr" | "erf" | "mos" | "mef" | "kdc" | "mrw"
        | "dcr" | "x3f" | "gpr" | "srw" => Some(Kind::Raw),
        _ => None,
    }
}

fn groups(dir: &Path, dirs: &mut Vec<PathBuf>) -> Result<Vec<Vec<(Kind, PathBuf)>>> {
    let mut groups = BTreeMap::<String, Vec<_>>::new();
    for item in fs::read_dir(dir)? {
        let entry = item?;
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if name.starts_with('.') {
            continue;
        }
        let file_type = entry.file_type()?;
        let path = entry.path();
        if file_type.is_dir() && !(name.starts_with("select ") && name.len() == 17) {
            dirs.push(path);
        } else if file_type.is_file() {
            let Some(k) = kind(&path) else { continue };
            let mut stem = Path::new(path.file_stem().context("No file stem")?);
            if k == Kind::Sidecar
                && matches!(kind(stem), Some(Kind::Image | Kind::Raw | Kind::Jpeg))
            {
                stem = Path::new(stem.file_stem().unwrap())
            }
            groups
                .entry(stem.to_string_lossy().to_lowercase())
                .or_default()
                .push((k, path));
        }
    }
    let mut rows = Vec::with_capacity(groups.len());
    for mut group in groups.into_values().rev() {
        group.sort_unstable();
        if group[0].0 != Kind::Sidecar {
            rows.push(group)
        }
    }
    Ok(rows)
}

pub fn index(
    state: &Access,
    token: u32,
    conn: &Connection,
    mut send: impl FnMut(Vec<Shot>) -> Result<()>,
) -> Result<()> {
    let root = state
        .lock()
        .unwrap()
        .source
        .clone()
        .filter(|v| v.0 == token)
        .context("Choose a photo folder")?
        .1;
    let prefix = serde_json::to_string(&root)?;
    let mut query = conn.prepare("SELECT picked,meta FROM culling WHERE k=?1")?;
    let mut batch = vec![];
    let mut last = Instant::now();
    let mut dirs = vec![root.clone()];
    while let Some(dir) = dirs.pop() {
        transfer::directory(&dir)?;
        for group in groups(&dir, &mut dirs)? {
            let mut identities = Vec::new();
            let mut files = Vec::new();
            let mut jpeg = None;
            let raw = group[0].0 == Kind::Raw;
            for (kind, path) in group {
                let m = path.symlink_metadata()?;
                let stamp = stamp::identity(&m)?;
                let mtime = m
                    .modified()?
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_millis() as u64;
                let relative = path
                    .strip_prefix(&root)?
                    .to_str()
                    .context("Invalid filename")?
                    .replace('\\', "/");
                identities.push((relative, m.len(), mtime));
                let mut reg = state.lock().unwrap();
                ensure!(
                    reg.source.as_ref().map(|v| v.0) == Some(token),
                    "Source changed"
                );
                let id = reg.register(path, stamp);
                files.push(id);
                if kind == Kind::Jpeg && jpeg.is_none() {
                    jpeg = Some(id)
                }
            }
            let (path, _, mtime) = identities[0].clone();
            identities.sort_unstable();
            let group_key = serde_json::to_string(&identities)?;
            let key = format!("{prefix}|{group_key}");
            let saved = query
                .query_row([&key], |row| {
                    Ok((row.get::<_, bool>(0)?, row.get::<_, Option<String>>(1)?))
                })
                .optional()?;
            let (picked, meta) = saved
                .map(|(picked, json)| (picked, json.and_then(|s| serde_json::from_str(&s).ok())))
                .unwrap_or_default();
            batch.push(Shot {
                key,
                path,
                id: files[0],
                files,
                raw,
                jpeg,
                mtime,
                picked,
                meta,
            });
            if batch.len() >= 192 || last.elapsed().as_millis() > 70 {
                send(std::mem::take(&mut batch))?;
                last = Instant::now();
            }
        }
    }
    if !batch.is_empty() {
        send(batch)?
    }
    send(vec![])
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn pairs_keep_their_sidecars_and_saved_decisions() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().canonicalize().unwrap();
        for name in [
            "A.CR3",
            "a.jpg",
            "A.CR3.xmp",
            "A.pp3",
            "orphan.xmp",
            "b.png",
            ".hidden.jpg",
        ] {
            fs::write(root.join(name), b"test").unwrap();
        }
        let reg = Access::default();
        let token = reg.lock().unwrap().grant(root.clone(), false);
        let mut db = crate::session::open(&root).unwrap();
        let mut rows = vec![];
        index(&reg, token, &db, |v| {
            rows.extend(v);
            Ok(())
        })
        .unwrap();
        assert_eq!(rows.len(), 2);
        let shot = rows.iter().find(|s| s.raw).unwrap();
        assert_eq!(shot.files.len(), 4);
        assert!(shot.jpeg.is_some());
        crate::session::save(&mut db, vec![(shot.key.clone(), true)], vec![]).unwrap();
        crate::session::save(
            &mut db,
            vec![],
            vec![(shot.key.clone(), serde_json::json!({"iso":100}))],
        )
        .unwrap();
        let mut restored = vec![];
        index(&reg, token, &db, |v| {
            restored.extend(v);
            Ok(())
        })
        .unwrap();
        assert_eq!(restored.iter().filter(|s| s.picked).count(), 1);
        assert_eq!(
            restored
                .iter()
                .find(|s| s.picked)
                .unwrap()
                .meta
                .as_ref()
                .unwrap()["iso"],
            100
        );
        reg.lock().unwrap().grant(root, false);
        assert!(index(&reg, token, &db, |_| Ok(())).is_err());
    }
}
