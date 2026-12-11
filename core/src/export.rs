//! Exportação — construção do comando FFmpeg para a versão desktop.
//!
//! A v1 web exporta com `MediaRecorder` (WebM, em tempo real).
//! A versão desktop usará o FFmpeg como *sidecar* (binário externo),
//! o que permite exportar muito mais rápido que o tempo real e com
//! codecs H.264/AAC (MP4). Este módulo gera os argumentos do comando.

use crate::project::{ClipKind, Project, Track};

/// Presets de qualidade (espelham a v1 web).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ExportPreset {
    Leve,
    Media,
    Alta,
}

impl ExportPreset {
    pub fn video_bitrate(self) -> &'static str {
        match self {
            ExportPreset::Leve => "600k",
            ExportPreset::Media => "1200k",
            ExportPreset::Alta => "2500k",
        }
    }
    pub fn crf(self) -> &'static str {
        match self {
            ExportPreset::Leve => "28",
            ExportPreset::Media => "23",
            ExportPreset::Alta => "18",
        }
    }
}

/// Configuração de exportação.
#[derive(Debug, Clone)]
pub struct ExportSettings {
    pub preset: ExportPreset,
    pub output_path: String,
    /// Caminho do binário `ffmpeg` (sidecar ou PATH).
    pub ffmpeg_path: String,
}

impl ExportSettings {
    pub fn new(output_path: impl Into<String>) -> Self {
        Self {
            preset: ExportPreset::Media,
            output_path: output_path.into(),
            ffmpeg_path: "ffmpeg".into(),
        }
    }
}

/// Entrada de mídia resolvida para o FFmpeg: (arquivo, início, duração).
pub struct MediaInput {
    pub path: String,
    pub start_ms: u64,
    pub duration_ms: u64,
}

/// Coleta as entradas de vídeo/imagem/áudio do projeto, em ordem de trilha.
pub fn collect_inputs(project: &Project) -> Vec<MediaInput> {
    let mut clips: Vec<_> = project
        .clips
        .iter()
        .filter(|c| matches!(c.kind, ClipKind::Video | ClipKind::Image | ClipKind::Audio))
        .filter_map(|c| {
            c.media_name.as_ref().map(|name| MediaInput {
                path: name.clone(),
                start_ms: c.trim_start_ms,
                duration_ms: c.duration_ms,
            })
        })
        .collect();
    clips.sort_by_key(|i| i.start_ms);
    clips
}

/// Monta os argumentos do FFmpeg (sem o nome do binário).
///
/// Estratégia (v1 desktop): concatena os clipes de V1 em sequência com
/// `concat`, aplica filtros básicos e codifica H.264 + AAC em MP4.
/// Textos (V2) e transições entram na v1.1 via `drawtext`/`xfade`.
pub fn build_ffmpeg_args(project: &Project, settings: &ExportSettings) -> Vec<String> {
    let inputs = collect_inputs(project);
    let mut args: Vec<String> = Vec::new();

    for input in &inputs {
        args.push("-ss".into());
        args.push(format!("{:.3}", input.start_ms as f64 / 1000.0));
        args.push("-t".into());
        args.push(format!("{:.3}", input.duration_ms as f64 / 1000.0));
        args.push("-i".into());
        args.push(input.path.clone());
    }

    if inputs.is_empty() {
        // Projeto só com clipes de cor/texto: gera fundo preto da duração total.
        let dur = project.duration_ms().max(1000) as f64 / 1000.0;
        args.push("-f".into());
        args.push("lavfi".into());
        args.push("-i".into());
        args.push(format!("color=c=black:s={}x{}:d={}", project.width, project.height, dur));
    }

    args.extend([
        "-c:v".into(), "libx264".into(),
        "-preset".into(), "veryfast".into(), // rápido e leve — ideal p/ máquinas fracas
        "-crf".into(), settings.preset.crf().into(),
        "-b:v".into(), settings.preset.video_bitrate().into(),
        "-pix_fmt".into(), "yuv420p".into(),
        "-c:a".into(), "aac".into(),
        "-b:a".into(), "128k".into(),
        "-movflags".into(), "+faststart".into(),
        "-y".into(),
        settings.output_path.clone(),
    ]);
    args
}

/// Retorna o comando completo como linha de texto (para log/debug).
pub fn build_command(project: &Project, settings: &ExportSettings) -> String {
    let mut parts = vec![settings.ffmpeg_path.clone()];
    parts.extend(build_ffmpeg_args(project, settings));
    parts.join(" ")
}

/// Trilhas de vídeo presentes no projeto (útil p/ validar antes de exportar).
pub fn has_video(project: &Project) -> bool {
    project
        .clips
        .iter()
        .any(|c| c.track == Track::V1 || c.track == Track::V2)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn args_contain_output() {
        let p = Project::new("t");
        let s = ExportSettings::new("saida.mp4");
        let args = build_ffmpeg_args(&p, &s);
        assert!(args.contains(&"saida.mp4".to_string()));
        assert!(args.contains(&"libx264".to_string()));
    }
}
