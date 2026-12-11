//! Operações de timeline: dividir, mover, cortar e detectar sobreposição.
//!
//! Todas as funções operam sobre `Project` e retornam `Result` com
//! mensagens em português, prontas para exibição na UI.

use crate::project::{Clip, Project};

/// Wrapper fino sobre `Project` com as operações de edição.
pub struct Timeline<'a> {
    pub project: &'a mut Project,
}

impl<'a> Timeline<'a> {
    pub fn new(project: &'a mut Project) -> Self {
        Self { project }
    }

    /// Divide o clipe `id` no instante `at_ms`. Retorna o id do novo clipe.
    pub fn split(&mut self, id: &str, at_ms: u64, new_id: String) -> Result<String, String> {
        let idx = self
            .project
            .clips
            .iter()
            .position(|c| c.id == id)
            .ok_or_else(|| "Clipe não encontrado.".to_string())?;
        let clip = &self.project.clips[idx];
        if at_ms <= clip.start_ms + 50 || at_ms >= clip.end_ms() - 50 {
            return Err("O cursor precisa estar dentro do clipe para dividir.".into());
        }
        let offset = at_ms - clip.start_ms;
        let mut right = clip.clone();
        right.id = new_id.clone();
        right.start_ms = at_ms;
        right.duration_ms = clip.duration_ms - offset;
        right.trim_start_ms = clip.trim_start_ms + (offset as f64 * clip.speed as f64) as u64;

        let left = &mut self.project.clips[idx];
        left.duration_ms = offset;
        self.project.clips.push(right);
        Ok(new_id)
    }

    /// Move o clipe para um novo início (ms), sem sair da timeline.
    pub fn move_clip(&mut self, id: &str, new_start_ms: u64) -> Result<(), String> {
        let clip = self
            .project
            .get_mut(id)
            .ok_or_else(|| "Clipe não encontrado.".to_string())?;
        clip.start_ms = new_start_ms;
        Ok(())
    }

    /// Corta a borda esquerda/direita do clipe.
    /// `new_start_ms`/`new_duration_ms` são os novos valores absolutos.
    pub fn trim(&mut self, id: &str, new_start_ms: u64, new_duration_ms: u64) -> Result<(), String> {
        let clip = self
            .project
            .get_mut(id)
            .ok_or_else(|| "Clipe não encontrado.".to_string())?;
        if new_duration_ms < 100 {
            return Err("Duração mínima de 0,1s.".into());
        }
        if new_start_ms > clip.start_ms {
            let delta = new_start_ms - clip.start_ms;
            clip.trim_start_ms += (delta as f64 * clip.speed as f64) as u64;
        }
        clip.start_ms = new_start_ms;
        clip.duration_ms = new_duration_ms;
        Ok(())
    }

    /// Verifica se dois clipes da mesma trilha se sobrepõem.
    pub fn overlaps(&self, a: &Clip, b: &Clip) -> bool {
        a.track == b.track && a.start_ms < b.end_ms() && b.start_ms < a.end_ms()
    }

    /// Encontra o primeiro conflito de sobreposição na trilha informada.
    pub fn find_overlap(&self, track: crate::project::Track) -> Option<(String, String)> {
        let mut clips: Vec<&Clip> = self
            .project
            .clips
            .iter()
            .filter(|c| c.track == track)
            .collect();
        clips.sort_by_key(|c| c.start_ms);
        for w in clips.windows(2) {
            if w[0].end_ms() > w[1].start_ms {
                return Some((w[0].id.clone(), w[1].id.clone()));
            }
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::project::{ClipKind, Track};

    fn project() -> Project {
        let mut p = Project::new("t");
        p.clips.push(Clip {
            id: "a".into(),
            kind: ClipKind::Video,
            media_name: None,
            name: "a".into(),
            track: Track::V1,
            start_ms: 0,
            duration_ms: 10_000,
            trim_start_ms: 2_000,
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
            color: "#fff".into(),
        });
        p
    }

    #[test]
    fn split_works() {
        let mut p = project();
        let new_id = Timeline::new(&mut p).split("a", 4000, "b".into()).unwrap();
        assert_eq!(new_id, "b");
        assert_eq!(p.clips.len(), 2);
        let right = p.get("b").unwrap();
        assert_eq!(right.start_ms, 4000);
        assert_eq!(right.trim_start_ms, 6000);
    }

    #[test]
    fn split_outside_fails() {
        let mut p = project();
        assert!(Timeline::new(&mut p).split("a", 20, "b".into()).is_err());
    }
}
