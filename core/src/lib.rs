//! # Sora Core — núcleo do Sora Editor
//!
//! Modelo de projeto, operações de timeline e construção do comando de
//! exportação (FFmpeg). Este crate é a base da futura versão desktop
//! (Tauri + Rust); a v1 web usa o mesmo modelo em JavaScript.
//!
//! Tempos são representados em **milissegundos** (`u64`) para evitar
//! erros de ponto flutuante ao dividir/cortar clipes.

pub mod export;
pub mod project;
pub mod timeline;

pub use export::{ExportPreset, ExportSettings};
pub use project::{Clip, ClipKind, Project, Track};
pub use timeline::Timeline;
