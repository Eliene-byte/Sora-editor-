# 🎬 Sora Editor

Editor de vídeo **desktop** extremamente leve com a facilidade do **Filmora** e o poder do **Premiere** — feito para rodar bem até em máquinas fracas.

> **Filosofia:** interface familiar (quem já usou Filmora se vira em 1 minuto), motor de timeline profissional (trilhas, corte, divisão, transições, filtros) e **núcleo em Rust** com app desktop via **Tauri** — sem frameworks pesados, sem Electron gigante.

---

## 📥 Baixar o app (sem compilar)

O **GitHub Actions** compila automaticamente o app para **Windows, macOS e Linux** a cada push na `main`:

1. Acesse a aba **Actions** do repositório → workflow **"Build Sora Editor"**
2. Clique no build mais recente → **Artifacts** (na parte de baixo da página)
3. Baixe o instalador do seu sistema:
   - **Windows:** `sora-editor-windows-latest` → `.msi` / `.exe` (NSIS)
   - **macOS:** `sora-editor-macos-latest` → `.dmg`
   - **Linux:** `sora-editor-ubuntu-22.04` → `.AppImage` / `.deb`

> 💡 Para publicar uma **Release** com os instaladores, crie uma tag: `git tag v1.0.0 && git push origin v1.0.0`

## ✨ O que o app já faz

| Recurso | Descrição |
|---|---|
| 🏠 **Tela inicial estilo Filmora** | Create Project, proporção (16:9, 9:16, 1:1, 4:3), Instant Mode e projetos recentes |
| 📁 **Importar mídia** | Vídeo, imagem e áudio — por botão ou arrastar e soltar |
| 🎞️ **Timeline estilo Filmora** | 3 trilhas (V2, V1, A1) com filmstrip de miniaturas, forma de onda, régua com timecode, cursor vermelho, zoom, bloquear/silenciar/ocultar trilhas |
| ✂️ **Cortar e dividir** | Arrastar bordas do clipe para cortar · tecla `C` divide no cursor |
| ▶️ **Player em tempo real** | Composição de camadas, filtros e transições no canvas (com qualidade Full/½/¼) |
| 🎨 **Filtros** | Preto e branco, sépia, quente, frio, vintage, vívido, suave |
| ✨ **Transições** | Fade, deslizar, zoom e dissolver na entrada do clipe |
| 🔤 **Textos** | Título, legenda e créditos sobre o vídeo (fonte, tamanho, cor) |
| ⚙️ **Propriedades + Project Info** | Posição, escala, rotação, opacidade, volume, velocidade (0.25×–4×) + dados do projeto |
| ↩️ **Desfazer / Refazer** | Histórico completo (Ctrl+Z / Ctrl+Y) + autosave |
| 💾 **Salvar projeto** | Arquivo `.sora.json`, validado pelo **núcleo Rust** ao salvar |
| ⬆️ **Exportar** | WebM (VP9/Opus) com vídeo + áudio, em 3 níveis de qualidade |
| 📷 **Snapshot** | Salvar o frame atual como imagem PNG |
| ⌨️ **Atalhos** | Espaço, J/K/L, setas, Home/End, Ctrl+S, Ctrl+E… (menu *Tools → Keyboard Shortcuts*) |

## 🚀 Como usar

1. Abra o app → **New Project** (escolha a proporção) ou **Instant Mode** para a demo
2. **Import Media** → arraste os arquivos para a timeline
3. Edite (corte, divida, aplique filtros/textos) e clique em **Export**

> 💡 O app também funciona no **navegador** (modo web): sirva a pasta `src/` com `python3 -m http.server 8000` e abra `http://localhost:8000`.

## 🦀 Arquitetura

```
Sora-editor-/
├── src/                    # interface (WebView do Tauri / navegador)
│   ├── index.html          # tela inicial + editor (estilo Filmora)
│   ├── css/styles.css      # tema escuro, CSS puro
│   └── js/app.js           # motor do editor — JS puro, zero dependências
├── core/                   # núcleo em Rust (sora-core)
│   ├── Cargo.toml
│   └── src/
│       ├── lib.rs          # API pública
│       ├── project.rs      # modelo de projeto/clipes (lê o JSON do frontend)
│       ├── timeline.rs     # dividir, mover, cortar, sobreposição
│       └── export.rs       # comando FFmpeg (H.264/AAC, preset "veryfast")
├── src-tauri/              # app desktop (Tauri 2)
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   ├── capabilities/
│   ├── icons/              # ícones gerados por scripts/generate_icon.py
│   └── src/main.rs         # comandos Rust (app_version, project_duration…)
├── scripts/
│   └── generate_icon.py    # gera PNG/ICO/ICNS dos ícones
├── .github/workflows/
│   └── build.yml           # compila Windows/macOS/Linux via GitHub Actions
└── package.json            # Tauri CLI (dev)
```

**Por que Tauri + Rust?** O app final pesa ~10 MB (contra ~150 MB de um Electron), abre rápido e roda bem em máquinas fracas. O núcleo Rust já implementa o modelo de projeto e a exportação via FFmpeg — base da **v2**, que exportará MP4 (H.264) muito mais rápido que o tempo real.

## 🔧 Desenvolvimento

**Pré-requisitos:** [Rust](https://rustup.rs/) + [Node.js](https://nodejs.org/) 20+

```bash
npm ci                 # instala o Tauri CLI
npm run dev            # roda o app em modo desenvolvimento
npm run build          # compila o app (instaladores em src-tauri/target/release/bundle/)
```

**Testar o núcleo Rust:**
```bash
cd core && cargo test
```

**Regenerar os ícones:**
```bash
python3 scripts/generate_icon.py
```

## 🗺️ Roadmap

- [x] **v1.0** — App desktop Tauri: tela inicial, timeline, filtros, transições, textos, exportação WebM
- [ ] **v1.1** — Transições entre clipes (`xfade`), keyframes, marcadores, forma de onda real do áudio
- [ ] **v2.0** — Exportação MP4 via FFmpeg (núcleo Rust), muito mais rápida que o tempo real
- [ ] **v2.1** — Efeitos de movimento, estabilização, legendas automáticas
- [ ] **v3.0** — IA: cortes automáticos, remoção de silêncio, legendas por voz

## 📄 Formato do projeto (`.sora.json`)

```json
{
  "app": "Sora Editor",
  "version": 2,
  "project": {
    "name": "Meu vídeo",
    "width": 1280,
    "height": 720,
    "fps": 30,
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

## 📜 Licença

MIT — use, modifique e distribua livremente.
