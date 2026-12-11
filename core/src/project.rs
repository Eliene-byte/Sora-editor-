//! Modelo de dados do projeto — espelha o `state.project` da v1 web.
//!
//! Os campos usam `#[serde(rename)]` para ler **exatamente** o JSON
//! salvo pelo frontend (`.sora.json`): tempos em segundos (float),
//! nomes como `type`, `start`, `duration`, `trimStart`, `fontSize`,
//! `mediaId`. Assim o núcleo Rust valida e processa projetos criados
//! na interface web/desktop sem conversão manual.

use serde::{Deserialize, Deserializer, Serialize};

/// Desserializa segundos (float) para milissegundos (u64).
fn sec_to_ms<'de, D>(d: D) -> Result<u64, D::Error>
where
    D: Deserializer<'de>,
{
    let s = f64::deserialize(d)?;
    Ok((s * 1000.0) as u64)
}

fn default_fps() -> u32 {
    30
}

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

/// Tipo de mídia de um clipe (mesmos valores do frontend: video, image, audio, text, color).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ClipKind {
    Video,
    Image,
    Audio,
    Text,
    Color,
}

/// Um clipe na timeline. Internamente os tempos são em milissegundos;
/// no JSON eles aparecem em segundos (como o frontend salva).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Clip {
    pub id: String,
    #[serde(rename = "type")]
    pub kind: ClipKind,
    /// Nome do arquivo de mídia (vínculo por nome, como na v1 web).
    #[serde(rename = "mediaId", default)]
    pub media_name: Option<String>,
    pub name: String,
    pub track: Track,
    /// Início na timeline (ms).
    #[serde(rename = "start", deserialize_with = "sec_to_ms")]
    pub start_ms: u64,
    /// Duração na timeline (ms).
    #[serde(rename = "duration", deserialize_with = "sec_to_ms")]
    pub duration_ms: u64,
    /// Ponto de entrada na mídia original (ms).
    #[serde(rename = "trimStart", deserialize_with = "sec_to_ms")]
    pub trim_start_ms: u64,
    /// Velocidade de reprodução (1.0 = normal).
    #[serde(default = "default_speed")]
    pub speed: f32,
    /// Volume 0..=100.
    #[serde(default = "default_volume")]
    pub volume: u8,
    /// Opacidade 0..=100.
    #[serde(default = "default_opacity")]
    pub opacity: u8,
    /// Escala 10..=300 (%).
    #[serde(default = "default_scale")]
    pub scale: u8,
    /// Deslocamento em pixels a partir do centro.
    #[serde(default)]
    pub x: i32,
    #[serde(default)]
    pub y: i32,
    /// Rotação em graus.
    #[serde(default)]
    pub rotation: i16,
    /// Filtro (mesmos ids do frontend: none, bw, sepia, warm, cool, vintage, vivid, soft).
    #[serde(default = "default_filter")]
    pub filter: String,
    /// Transição de entrada (none, fade, slide, zoom, dissolve).
    #[serde(default = "default_filter")]
    pub transition: String,
    /// Texto (apenas `ClipKind::Text`).
    #[serde(default)]
    pub text: String,
    #[serde(rename = "fontSize", default = "default_font_size")]
    pub font_size: u32,
    #[serde(default = "default_color")]
    pub color: String,
}

fn default_speed() -> f32 { 1.0 }
fn default_volume() -> u8 { 100 }
fn default_opacity() -> u8 { 100 }
fn default_scale() -> u8 { 100 }
fn default_filter() -> String { "none".into() }
fn default_font_size() -> u32 { 64 }
fn default_color() -> String { "#ffffff".into() }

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
    #[serde(default = "default_fps")]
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

    #[test]
    fn parses_frontend_json() {
        // JSON exatamente como o frontend salva (segundos, nomes web).
        // r## porque o JSON contém "#ffffff" — com r# o literal
        // terminaria errado em `"#`.
        let json = r##"{
            "name": "Demo", "width": 1280, "height": 720,
            "clips": [{
                "id": "abc", "type": "video", "mediaId": "m1", "name": "clipe",
                "track": "V1", "start": 1.5, "duration": 8.5, "trimStart": 0.5,
                "speed": 1, "volume": 100, "opacity": 100, "scale": 100,
                "x": 0, "y": 0, "rotation": 0, "filter": "none", "transition": "fade",
                "text": "", "fontSize": 64, "color": "#ffffff", "hue": 260
            }]
        }"##;
        let p: Project = serde_json::from_str(json).unwrap();
        assert_eq!(p.fps, 30); // default
        assert_eq!(p.duration_ms(), 10_000); // 1.5s + 8.5s
        assert_eq!(p.clips[0].start_ms, 1500);
        assert_eq!(p.clips[0].trim_start_ms, 500);
    }
}
