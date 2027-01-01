#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

// Standalone game host for Pinball Maker's Windows exporter.
//
// An exported .exe is this small launcher with a zip payload (the player app,
// the chosen tables, graphics and settings) appended to it:
//
//   [launcher exe][zip payload][payload length u64 LE][16-byte magic]
//
// On launch the host reads its own binary, unpacks the payload into
// %LOCALAPPDATA%\PinballGames\<gameId>\app, serves it on a loopback-only HTTP
// port and opens a WebView2 window on the exported game's custom start screen.
// High scores are stored in %LOCALAPPDATA%\PinballGames\<gameId>\scores.json,
// so they survive closing the game and work offline.

use std::fs;
use std::io::{Cursor, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock};
use std::thread;
use std::time::Duration;

use serde::Deserialize;
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

const MAGIC: &[u8; 16] = b"PINBALLGAME00001";
const TRAILER_LEN: usize = 8 + 16;

static APP_HANDLE: OnceLock<tauri::AppHandle> = OnceLock::new();

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct HostConfig {
    #[serde(default = "default_game_id")]
    game_id: String,
    #[serde(default = "default_title")]
    title: String,
    #[serde(default = "default_width")]
    width: u32,
    #[serde(default = "default_height")]
    height: u32,
    #[serde(default)]
    fullscreen: bool,
    #[serde(default = "default_true")]
    vsync: bool,
}

impl Default for HostConfig {
    fn default() -> Self {
        HostConfig {
            game_id: default_game_id(),
            title: default_title(),
            width: default_width(),
            height: default_height(),
            fullscreen: false,
            vsync: true,
        }
    }
}

fn default_game_id() -> String {
    "pinball-game".to_string()
}
fn default_title() -> String {
    "Pinball Game".to_string()
}
fn default_width() -> u32 {
    1280
}
fn default_height() -> u32 {
    720
}
fn default_true() -> bool {
    true
}

struct Shared {
    app_dir: PathBuf,
    scores_path: PathBuf,
    log_path: PathBuf,
    selftest_path: PathBuf,
}

fn data_root() -> PathBuf {
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        if !local.trim().is_empty() {
            return PathBuf::from(local).join("PinballGames");
        }
    }
    if let Ok(home) = std::env::var("HOME") {
        return PathBuf::from(home).join(".pinball-games");
    }
    std::env::temp_dir().join("PinballGames")
}

fn safe_dir_name(id: &str) -> String {
    let cleaned: String = id
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '-'
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches('-').to_string();
    if trimmed.is_empty() {
        "pinball-game".to_string()
    } else {
        trimmed.chars().take(64).collect()
    }
}

fn extract_payload(exe_bytes: &[u8]) -> Result<Vec<u8>, String> {
    if exe_bytes.len() < TRAILER_LEN + 4 {
        return Err("this executable has no embedded game payload".into());
    }
    let trailer = &exe_bytes[exe_bytes.len() - TRAILER_LEN..];
    if &trailer[8..] != MAGIC {
        return Err("this executable has no embedded game payload".into());
    }
    let mut len_bytes = [0u8; 8];
    len_bytes.copy_from_slice(&trailer[0..8]);
    let len = u64::from_le_bytes(len_bytes) as usize;
    let start = exe_bytes
        .len()
        .checked_sub(TRAILER_LEN + len)
        .ok_or_else(|| "embedded game payload is truncated".to_string())?;
    Ok(exe_bytes[start..exe_bytes.len() - TRAILER_LEN].to_vec())
}

fn read_host_config(payload: &[u8]) -> HostConfig {
    let mut archive = match zip::ZipArchive::new(Cursor::new(payload)) {
        Ok(a) => a,
        Err(_) => return HostConfig::default(),
    };
    if let Ok(mut file) = archive.by_name("host-config.json") {
        let mut text = String::new();
        if file.read_to_string(&mut text).is_ok() {
            if let Ok(cfg) = serde_json::from_str::<HostConfig>(&text) {
                return cfg;
            }
        }
    }
    HostConfig::default()
}

fn extract_zip(payload: &[u8], app_dir: &Path) -> Result<(), String> {
    let mut archive =
        zip::ZipArchive::new(Cursor::new(payload)).map_err(|e| format!("bad game archive: {e}"))?;
    if app_dir.exists() {
        let _ = fs::remove_dir_all(app_dir);
    }
    fs::create_dir_all(app_dir).map_err(|e| format!("cannot create game folder: {e}"))?;
    for i in 0..archive.len() {
        let mut file = archive
            .by_index(i)
            .map_err(|e| format!("bad archive entry: {e}"))?;
        let enclosed = match file.enclosed_name() {
            Some(p) => p.to_path_buf(),
            None => continue,
        };
        let out_path = app_dir.join(&enclosed);
        if file.is_dir() {
            let _ = fs::create_dir_all(&out_path);
            continue;
        }
        if let Some(parent) = out_path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let mut out = fs::File::create(&out_path).map_err(|e| format!("cannot write game files: {e}"))?;
        std::io::copy(&mut file, &mut out).map_err(|e| format!("cannot write game files: {e}"))?;
    }
    Ok(())
}

fn port_for(game_id: &str) -> u16 {
    let mut h: u32 = 2166136261;
    for b in game_id.as_bytes() {
        h ^= *b as u32;
        h = h.wrapping_mul(16777619);
    }
    47100 + (h % 700) as u16
}

fn bind_local(base: u16) -> Result<(TcpListener, u16), String> {
    for offset in 0..60u16 {
        let port = base.wrapping_add(offset);
        if port < 1024 {
            continue;
        }
        if let Ok(listener) = TcpListener::bind(("127.0.0.1", port)) {
            return Ok((listener, port));
        }
    }
    let listener =
        TcpListener::bind(("127.0.0.1", 0)).map_err(|e| format!("cannot open a local port: {e}"))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    Ok((listener, port))
}

fn find_header_end(buf: &[u8]) -> Option<usize> {
    buf.windows(4).position(|w| w == b"\r\n\r\n")
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(v) = u8::from_str_radix(hex, 16) {
                    out.push(v);
                    i += 3;
                    continue;
                }
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn mime_for(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .as_deref()
    {
        Some("html") | Some("htm") => "text/html; charset=utf-8",
        Some("js") | Some("mjs") => "text/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("json") => "application/json; charset=utf-8",
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("gif") => "image/gif",
        Some("webp") => "image/webp",
        Some("svg") => "image/svg+xml",
        Some("ico") => "image/x-icon",
        Some("mp3") => "audio/mpeg",
        Some("ogg") => "audio/ogg",
        Some("wav") => "audio/wav",
        Some("mp4") => "video/mp4",
        _ => "application/octet-stream",
    }
}

fn respond(stream: &mut TcpStream, status: u16, content_type: &str, body: &[u8]) {
    let reason = match status {
        200 => "OK",
        204 => "No Content",
        400 => "Bad Request",
        404 => "Not Found",
        405 => "Method Not Allowed",
        _ => "Error",
    };
    let head = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(head.as_bytes());
    let _ = stream.write_all(body);
    let _ = stream.flush();
}

fn write_scores(shared: &Shared, body: &[u8]) -> std::io::Result<()> {
    if let Some(parent) = shared.scores_path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let tmp = shared.scores_path.with_extension("json.tmp");
    fs::write(&tmp, body)?;
    fs::rename(&tmp, &shared.scores_path)?;
    Ok(())
}

fn handle_client(mut stream: TcpStream, shared: Arc<Shared>) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(8)));
    let mut buf: Vec<u8> = Vec::new();
    let mut tmp = [0u8; 8192];
    let header_end;
    loop {
        match stream.read(&mut tmp) {
            Ok(0) => return,
            Ok(n) => {
                buf.extend_from_slice(&tmp[..n]);
                if let Some(pos) = find_header_end(&buf) {
                    header_end = pos;
                    break;
                }
                if buf.len() > 131072 {
                    return;
                }
            }
            Err(_) => return,
        }
    }
    let head = String::from_utf8_lossy(&buf[..header_end]).to_string();
    let mut lines = head.split("\r\n");
    let request_line = lines.next().unwrap_or("");
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("GET").to_string();
    let target = parts.next().unwrap_or("/").to_string();
    let mut content_length: usize = 0;
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            if k.trim().eq_ignore_ascii_case("content-length") {
                content_length = v.trim().parse().unwrap_or(0);
            }
        }
    }
    if content_length > 32 * 1024 * 1024 {
        return;
    }
    let body_start = header_end + 4;
    while buf.len() < body_start + content_length {
        match stream.read(&mut tmp) {
            Ok(0) => break,
            Ok(n) => {
                buf.extend_from_slice(&tmp[..n]);
                if buf.len() > body_start + 32 * 1024 * 1024 {
                    break;
                }
            }
            Err(_) => break,
        }
    }
    let body: Vec<u8> = if buf.len() > body_start {
        buf[body_start..buf.len().min(body_start + content_length)].to_vec()
    } else {
        Vec::new()
    };
    let path = target.split('?').next().unwrap_or("/").to_string();

    // ---- host endpoints
    if path == "/__scores" {
        if method == "POST" {
            match write_scores(&shared, &body) {
                Ok(_) => respond(&mut stream, 200, "application/json", b"{\"ok\":true}"),
                Err(_) => respond(&mut stream, 400, "application/json", b"{\"ok\":false}"),
            }
        } else {
            let data = fs::read(&shared.scores_path).unwrap_or_else(|_| b"{}".to_vec());
            respond(&mut stream, 200, "application/json", &data);
        }
        return;
    }
    if path == "/__log" {
        if let Some(parent) = shared.log_path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if let Ok(mut f) = fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&shared.log_path)
        {
            let line = String::from_utf8_lossy(&body);
            let _ = writeln!(f, "{line}");
        }
        respond(&mut stream, 200, "application/json", b"{\"ok\":true}");
        return;
    }
    if path == "/__fullscreen" {
        let on = body == b"1" || body == b"true";
        if let Some(handle) = APP_HANDLE.get() {
            let h = handle.clone();
            let _ = handle.run_on_main_thread(move || {
                if let Some(win) = h.get_webview_window("main") {
                    let _ = win.set_fullscreen(on);
                }
            });
        }
        respond(&mut stream, 200, "application/json", b"{\"ok\":true}");
        return;
    }
    if path == "/__exit" {
        respond(&mut stream, 200, "application/json", b"{\"ok\":true}");
        thread::sleep(Duration::from_millis(80));
        std::process::exit(0);
    }
    if path == "/__selftest" {
        if let Some(parent) = shared.selftest_path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let _ = fs::write(&shared.selftest_path, &body);
        respond(&mut stream, 200, "application/json", b"{\"ok\":true}");
        thread::sleep(Duration::from_millis(200));
        std::process::exit(0);
    }

    if method != "GET" {
        respond(&mut stream, 405, "text/plain; charset=utf-8", b"Method Not Allowed");
        return;
    }

    // ---- static game files
    let decoded = percent_decode(&path);
    let rel = if decoded == "/" || decoded.is_empty() {
        "index.html".to_string()
    } else {
        decoded.trim_start_matches('/').to_string()
    };
    if rel.contains("..") || rel.contains(':') || rel.contains('\\') {
        respond(&mut stream, 404, "text/plain; charset=utf-8", b"Not Found");
        return;
    }
    let file_path = shared.app_dir.join(&rel);
    match fs::read(&file_path) {
        Ok(data) => respond(&mut stream, 200, mime_for(&file_path), &data),
        Err(_) => respond(&mut stream, 404, "text/plain; charset=utf-8", b"Not Found"),
    }
}

fn write_failure_note(shared: Option<&Shared>, message: &str) {
    let text = format!("{message}\n");
    if let Some(s) = shared {
        let _ = fs::write(&s.log_path, &text);
    } else {
        let root = data_root();
        let _ = fs::create_dir_all(&root);
        let _ = fs::write(root.join("player-error.log"), &text);
    }
    eprintln!("{message}");
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let selftest = args
        .iter()
        .find_map(|a| a.strip_prefix("--selftest=").map(|s| s.to_string()));

    let exe_path = std::env::current_exe().unwrap_or_else(|_| PathBuf::from("pinball-game.exe"));
    let exe_bytes = match fs::read(&exe_path) {
        Ok(b) => b,
        Err(e) => {
            write_failure_note(None, &format!("Could not read the game executable: {e}"));
            return;
        }
    };
    let payload = match extract_payload(&exe_bytes) {
        Ok(p) => p,
        Err(e) => {
            write_failure_note(None, &format!("{e}"));
            return;
        }
    };
    let cfg = read_host_config(&payload);
    let game_root = data_root().join(safe_dir_name(&cfg.game_id));
    let app_dir = game_root.join("app");
    if let Err(e) = extract_zip(&payload, &app_dir) {
        write_failure_note(None, &format!("{e}"));
        return;
    }
    let shared = Arc::new(Shared {
        app_dir,
        scores_path: game_root.join("scores.json"),
        log_path: game_root.join("player.log"),
        selftest_path: game_root.join("selftest-result.json"),
    });

    let (listener, port) = match bind_local(port_for(&cfg.game_id)) {
        Ok(x) => x,
        Err(e) => {
            write_failure_note(Some(&shared), &e);
            return;
        }
    };
    {
        let shared_srv = shared.clone();
        thread::spawn(move || {
            for stream in listener.incoming() {
                match stream {
                    Ok(s) => {
                        let sh = shared_srv.clone();
                        thread::spawn(move || handle_client(s, sh));
                    }
                    Err(_) => {
                        thread::sleep(Duration::from_millis(5));
                    }
                }
            }
        });
    }

    let mut url = format!("http://127.0.0.1:{port}/index.html");
    if let Some(mode) = &selftest {
        url.push_str(&format!("?selftest={mode}"));
    }

    let cfg_for_window = cfg.clone();
    let shared_for_run = shared.clone();
    let run_result = tauri::Builder::default()
        .setup(move |app| {
            let handle = app.handle().clone();
            let _ = APP_HANDLE.set(handle.clone());
            let parsed: tauri::Url = url
                .parse()
                .map_err(|e| Box::<dyn std::error::Error>::from(format!("bad local url: {e}")))?;
            let mut builder =
                WebviewWindowBuilder::new(app, "main", WebviewUrl::External(parsed))
                    .title(cfg_for_window.title.clone())
                    .inner_size(cfg_for_window.width as f64, cfg_for_window.height as f64)
                    .min_inner_size(640.0, 480.0)
                    .resizable(true)
                    .fullscreen(cfg_for_window.fullscreen)
                    .browser_accelerator_keys(false);
            if !cfg_for_window.fullscreen {
                builder = builder.center();
            }
            let window = builder
                .build()
                .map_err(|e| Box::<dyn std::error::Error>::from(format!("could not open the game window: {e}")))?;
            let _ = window.set_focus();
            Ok(())
        })
        .run(tauri::generate_context!());

    if let Err(e) = run_result {
        write_failure_note(Some(&shared_for_run), &format!("The game window failed to start: {e}"));
    }
}
