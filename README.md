# Mapa ISCTE IA

Mapa vetorial SVG 2D interativo e instalável como PWA para **ISCTE Lisboa (Cidade Universitária)** e **ISCTE-Sintra**, com pesquisa fuzzy instantânea e motor de navegação **A\*** multi-piso e multi-edifício.

## Arquitetura

- **Zero dependências externas / zero APIs pagas:** HTML5, CSS3, Vanilla JS (ES Modules) e compilador de grafos em Python 3 stdlib (`tools/build_campus.py`).
- **Lazy load por campus:** `data/manifest.json` carrega apenas o bundle JSON do campus ativo (`data/campuses/lisboa.json` ou `data/campuses/sintra.json`).
- **Routing A\* admissível (`js/astar.js`):** modo padrão e **Modo Acessível** (sem escadas), estimação de tempo a pé (`1,2 m/s`), instruções passo a passo e troca rápida entre pisos envolvidos na rota.
- **Publicação GitHub Pages:** workflow `.github/workflows/deploy-pages.yml` compila os grafos e publica exclusivamente os ficheiros estáticos públicos (`index.html`, `manifest.webmanifest`, `sw.js`, `css/`, `js/`, `data/`).

## Compilar Plantas Localmente (Fish)

```fish
python3 tools/build_campus.py
python3 -m http.server 8080
```
