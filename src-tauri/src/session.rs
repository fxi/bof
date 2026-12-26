use anyhow::{Context, Result};
use rusqlite::{params, Connection, OptionalExtension};
use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};

pub type Access = Arc<Mutex<Registry>>;
#[derive(Default)]
pub struct Registry {
    next: u32,
    pub source: Option<(u32, PathBuf)>,
    dest: Option<(u32, PathBuf)>,
    pub files: HashMap<u32, (PathBuf, String)>,
}
impl Registry {
    pub fn grant(&mut self, path: PathBuf, write: bool) -> u32 {
        self.next += 1;
        let entry = Some((self.next, path));
        if write {
            self.dest = entry
        } else {
            self.source = entry;
            self.dest = None;
            self.files.clear()
        }
        self.next
    }
    pub fn register(&mut self, path: PathBuf, stamp: String) -> u32 {
        self.next += 1;
        self.files.insert(self.next, (path, stamp));
        self.next
    }
    pub fn dest(&self, token: u32) -> Result<PathBuf> {
        let (_, root) = self
            .dest
            .as_ref()
            .filter(|(id, _)| *id == token)
            .context("Choose output folder")?;
        Ok(root.clone())
    }
}

pub fn open(base: &Path) -> Result<Connection> {
    fs::create_dir_all(base)?;
    let conn = Connection::open(base.join("bof.sqlite"))?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS culling(k TEXT PRIMARY KEY, meta TEXT, picked INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS last_source(id INTEGER PRIMARY KEY, path TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS receipts(src TEXT,dst TEXT,stamp TEXT,sha TEXT);",
    )?;
    Ok(conn)
}

pub fn last_source(conn: &Connection) -> Result<Option<PathBuf>> {
    let last: Option<String> = conn
        .query_row("SELECT path FROM last_source WHERE id=1", [], |row| {
            row.get(0)
        })
        .optional()?;
    if let Some(path) = last.map(PathBuf::from) {
        if path.is_dir() && path.canonicalize()? == path {
            return Ok(Some(path));
        }
    }

    Ok(None)
}

pub fn save(
    conn: &mut Connection,
    picks: Vec<(String, bool)>,
    metadata: Vec<(String, serde_json::Value)>,
) -> Result<()> {
    let tx = conn.transaction()?;
    for (key, value) in picks {
        tx.execute(
            "INSERT INTO culling(k,picked) VALUES(?1,?2)
                 ON CONFLICT(k) DO UPDATE SET picked=excluded.picked",
            params![key, value],
        )?;
    }
    for (key, meta) in metadata {
        tx.execute(
            "INSERT INTO culling(k,meta) VALUES(?1,?2)
                 ON CONFLICT(k) DO UPDATE SET meta=excluded.meta",
            params![key, meta.to_string()],
        )?;
    }
    tx.commit()?;

    Ok(())
}
