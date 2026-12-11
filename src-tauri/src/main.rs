//! Sora Editor — binário desktop (Tauri 2 + núcleo Rust).
//!
//! A interface roda no WebView (frontend em `../src`), enquanto o
//! núcleo (`sora-core`) valida e processa os projetos no lado Rust.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use sora_core::Project;

/// Versão do app (exibida na tela inicial e no "Sobre").
#[tauri::command]
fn app_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

/// Valida o JSON do projeto no núcleo Rust e retorna a duração (ms).
/// Chamado pelo frontend ao salvar o projeto.
#[tauri::command]
fn project_duration(json: String) -> Result<u64, String> {
    let project: Project = serde_json::from_str(&json).map_err(|e| e.to_string())?;
    Ok(project.duration_ms())
}

/// Valida o JSON do projeto no núcleo Rust (retorna true se tem clipes).
#[tauri::command]
fn validate_project(json: String) -> Result<bool, String> {
    let project: Project = serde_json::from_str(&json).map_err(|e| e.to_string())?;
    Ok(!project.clips.is_empty())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            app_version,
            project_duration,
            validate_project
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o Sora Editor");
}
