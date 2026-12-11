# 🎬 Sora Editor

Editor de vídeo **extremamente leve** com a facilidade do **Filmora** e o poder do **Premiere** — feito para rodar bem até em máquinas fracas.

> **Filosofia:** interface familiar (quem já usou Filmora se vira em 1 minuto), motor de timeline profissional (trilhas, corte, divisão, transições, filtros) e **zero dependências pesadas** — a v1 é HTML/CSS/JavaScript puro, sem frameworks, sem build, sem instalação.

---

## ✨ O que a v1 já faz

| Recurso | Descrição |
|---|---|
| 📁 **Importar mídia** | Vídeo, imagem e áudio — por botão ou arrastar e soltar na janela |
| 🎞️ **Timeline estilo Filmora** | 3 trilhas (V2, V1, A1), régua, cursor, zoom, arrastar clipes entre trilhas |
| ✂️ **Cortar e dividir** | Arrastar bordas do clipe para cortar · tecla `C` divide no cursor |
| ▶️ **Pré-visualização em tempo real** | Canvas com composição de camadas, filtros e transições |
| 🎨 **Filtros** | Preto e branco, sépia, quente, frio, vintage, vívido, suave |
| ✨ **Transições** | Fade, deslizar, zoom e dissolver na entrada do clipe |
| 🔤 **Textos** | Título, legenda e créditos sobre o vídeo (fonte, tamanho, cor) |
| ⚙️ **Propriedades** | Posição, escala, rotação, opacidade, volume, velocidade (0.25×–4×) |
| ↩️ **Desfazer / Refazer** | Histórico completo (Ctrl+Z / Ctrl+Y) + autosave no navegador |
| 💾 **Salvar projeto** | Arquivo `.sora.json` (reabra e reimporte as mídias) |
| ⬆️ **Exportar** | WebM (VP9/Opus) com vídeo + áudio, em 3 níveis de qualidade |
| ⌨️ **Atalhos** | Espaço, J/K/L, setas, Home/End, Ctrl+S, Ctrl+E… (menu *Projeto → Atalhos*) |
| 🖥️ **Resoluções** | 480p leve, 720p, 1080p, quadrado e vertical (9:16) |

## 🚀 Como usar

Basta abrir o `index.html` no navegador — **não precisa instalar nada**:

```bash
# opção 1: servidor local simples (recomendado)
python3 -m http.server 8000
# abra http://localhost:8000

# opção 2: Node
npx serve .
```

Fluxo básico: **Importar mídia → arrastar para a timeline → editar → Exportar**.

> 💡 Clique em **Demo** (painel esquerdo ou menu *Projeto*) para ver o editor funcionando sem importar nada.

## 🦀 Arquitetura (por que é tão leve)

```
Sora-editor-/
├── index.html          # estrutura da interface (estilo Filmora)
├── css/styles.css      # tema escuro, CSS puro (~10 KB)
├── js/app.js           # motor do editor — JS puro, zero dependências (~40 KB)
├── core/               # núcleo em Rust (versão desktop)
│   ├── Cargo.toml
│   └── src/
│       ├── lib.rs      # API pública
│       ├── project.rs  # modelo de projeto/clipes (serde JSON)
│       ├── timeline.rs # dividir, mover, cortar, sobreposição
│       └── export.rs   # comando FFmpeg (H.264/AAC, preset "veryfast")
└── src-tauri/          # config Tauri p/ empacotar como app desktop
```

**Por que Rust no núcleo?** A v1 web é propositalmente simples (roda em qualquer máquina, sem build). O núcleo Rust (`core/`) já implementa o mesmo modelo de projeto com tempos em milissegundos e a exportação via FFmpeg — base da **v2 desktop (Tauri)**, que exportará MP4 muito mais rápido que o tempo real, sem travar a máquina.

## 🗺️ Roadmap

- [x] **v1.0** — Editor web completo: timeline, filtros, transições, textos, exportação WebM
- [ ] **v1.1** — Transições entre clipes (`xfade`), keyframes, marcadores, formas de onda de áudio
- [ ] **v2.0** — App desktop Tauri + núcleo Rust + FFmpeg (MP4 H.264, exportação acelerada)
- [ ] **v2.1** — Efeitos de movimento, estabilização, legendas automáticas
- [ ] **v3.0** — IA: cortes automáticos, remoção de silêncio, legendas por voz

## 📄 Formato do projeto (`.sora.json`)

```json
{
  "app": "Sora Editor",
  "version": 1,
  "project": {
    "name": "Meu vídeo",
    "width": 1280,
    "height": 720,
    "clips": [
      { "id": "abc123", "type": "video", "mediaId": "...", "name": "clipe",
        "track": "V1", "start": 0, "duration": 8.5, "trimStart": 1.2,
        "speed": 1, "volume": 100, "opacity": 100, "scale": 100,
        "x": 0, "y": 0, "rotation": 0, "filter": "none", "transition": "fade" }
    ]
  }
}
```

As mídias são vinculadas **pelo nome do arquivo** — ao reabrir um projeto, reimporte os mesmos arquivos.

## 🔧 Desenvolvimento

- **Web (v1):** edite `index.html`, `css/styles.css` e `js/app.js` — recarregue a página. Sem build, sem dependências.
- **Rust (núcleo):** `cd core && cargo test` (requer [Rust](https://rustup.rs/)).

## 📜 Licença

MIT — use, modifique e distribua livremente.
