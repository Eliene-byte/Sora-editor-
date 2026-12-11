//! Modelo de dados do projeto — espelha o `state.project` da v1 web.

use serde::{Deserialize, Serialize};

/// Trilhas da timeline. `V2` fica por cima de `V1`; `A1` é áudio.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Track {
    V1,
    V2,
    A1,
}

impl Track {
    /// Ordem de desenho no monitor (maior = desenhado por cima).
    pub fn z_order(self) -> i32 {
        match self {
            Track::V1 => 0,
            Track::V2 => 1,
            Track::A1 => -1,
        }
    }
}

/// Tipo de mídia de um clipe.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ClipKind {
    Video,
    Image,
    Audio,
    Text,
    Color,
}

/// Um clipe na timeline. Tempos em milissegundos.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Clip {
    pub id: String,
    pub kind: ClipKind,
    /// Nome do arquivo de mídia (vínculo por nome, como na v1 web).
    pub media_name: Option<String>,
    pub name: String,
    pub track: Track,
    /// Início na timeline (ms).
    pub start_ms: u64,
    /// Duração na timeline (ms).
    pub duration_ms: u64,
    /// Ponto de entrada na mídia original (ms).
    pub trim_start_ms: u64,
    /// Velocidade de reprodução (1.0 = normal).
    pub speed: f32,
    /// Volume 0..=100.
    pub volume: u8,
    /// Opacidade 0..=100.
    pub opacity: u8,
    /// Escala 10..=300 (%).
    pub scale: u8,
    /// Deslocamento em pixels a partir do centro.
    pub x: i32,
    pub y: i32,
    /// Rotação em graus.
    pub rotation: i16,
    /// Filtro CSS-like (mesmos ids da v1 web: none, bw, sepia, warm, cool, vintage, vivid, soft).
    pub filter: String,
    /// Transição de entrada (none, fade, slide, zoom, dissolve).
    pub transition: String,
    /// Texto (apenas `ClipKind::Text`).
    pub text: String,
    pub font_size: u32,
    pub color: String,
}

impl Clip {
    /// Fim do clipe na timeline (ms).
    pub fn end_ms(&self) -> u64 {
        self.start_ms + self.duration_ms
    }

    /// O instante `t` (ms) está dentro deste clipe?
    pub fn contains(&self, t: u64) -> bool {
        t >= self.start_ms && t < self.end_ms()
    }

    /// Posição correspondente na mídia original para o instante `t`.
    pub fn source_ms_at(&self, t: u64) -> u64 {
        self.trim_start_ms + ((t - self.start_ms) as f64 * self.speed as f64) as u64
    }
}

/// Projeto completo — serializável em JSON (`.sora.json`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Project {
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub fps: u32,
    pub clips: Vec<Clip>,
}

impl Project {
    pub fn new(name: impl Into<String>) -> Self {
        Self {
            name: name.into(),
            width: 1280,
            height: 720,
            fps: 30,
            clips: Vec::new(),
        }
    }

    /// Duração total da timeline (ms) — fim do último clipe.
    pub fn duration_ms(&self) -> u64 {
        self.clips.iter().map(Clip::end_ms).max().unwrap_or(0)
    }

    /// Clipes ativos no instante `t`, ordenados para desenho (V1 → V2).
    pub fn active_at(&self, t: u64) -> Vec<&Clip> {
        let mut v: Vec<&Clip> = self.clips.iter().filter(|c| c.contains(t)).collect();
        v.sort_by_key(|c| c.track.z_order());
        v
    }

    pub fn get(&self, id: &str) -> Option<&Clip> {
        self.clips.iter().find(|c| c.id == id)
    }

    pub fn get_mut(&mut self, id: &str) -> Option<&mut Clip> {
        self.clips.iter_mut().find(|c| c.id == id)
    }

    pub fn remove(&mut self, id: &str) -> bool {
        let before = self.clips.len();
        self.clips.retain(|c| c.id != id);
        self.clips.len() != before
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn clip(start: u64, dur: u64) -> Clip {
        Clip {
            id: "a".into(),
            kind: ClipKind::Video,
            media_name: Some("video.mp4".into()),
            name: "video".into(),
            track: Track::V1,
            start_ms: start,
            duration_ms: dur,
            trim_start_ms: 0,
            speed: 1.0,
            volume: 100,
            opacity: 100,
            scale: 100,
            x: 0,
            y: 0,
            rotation: 0,
            filter: "none".into(),
            transition: "none".into(),
            text: String::new(),
            font_size: 64,
            color: "#ffffff".into(),
        }
    }

    #[test]
    fn active_at_respects_order() {
        let mut p = Project::new("t");
        p.clips.push(clip(0, 5000));
        assert_eq!(p.active_at(1000).len(), 1);
        assert!(p.active_at(9000).is_empty());
        assert_eq!(p.duration_ms(), 5000);
    }
}
