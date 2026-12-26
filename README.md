# Mapa ISCTE IA (`v1.0`)

**Demo pública (GitHub Pages):** https://gabri3lazevedo.github.io/mapa-iscte-ia/

Mapa vetorial SVG 2D interativo e instalável como PWA para **ISCTE Lisboa (Cidade Universitária)** e **ISCTE-Sintra** (BNU, Módulos M1 e Palacete), com Vista Geral data-driven, pesquisa fuzzy instantânea, 9 temas (AMOLED por omissão) e navegação **A\*** multi-piso e multi-edifício.

## Destaques da v1.0

- **Cartografia Vetorial Editorial:** Envolvente exterior reforçada vs divisórias finas, corredores com *casing* duplo (cruzamentos fundidos), `<pattern>` SVG leves em pátios, zonas verdes e terraços, paleta contida via `color-mix()` nos 9 temas, ícones 100% SVG monocromáticos e **LOD real em 3 níveis** (`lod-low` / `lod-mid` / `lod-high`) com escala métrica dinâmica e bússola Norte.
- **Rotas A\* Interativas no Mapa (`js/astar.js`):** Navegação multi-piso/multi-edifício com admissibilidade ($h \le h^*$) verificada por Dijkstra real em `tools/build_campus.py --strict`, ETA físico, **Modo Acessível** (sem escadas), motor *"Mais Próximo"* e **pílulas vetoriais clicáveis de transferência** diretamente no SVG (ex.: `↑ Piso 4`, `→ Ed. 2`).
- **Acabamento "AI Center" + Mobile-First:** Painéis *floating glass* com realce superior subtil, `tabular-nums`, sidebar colapsável para carril (`70px`), 9 temas (`Meia-Noite`, `Escuro Slate`, `Nord`, `Dracula`, `Floresta`, `Espresso`, `Claro Suave`, `Sépia`, `Menta`) WCAG AA, planeador não-destrutivo, zero overflow em `390×844` e `prefers-reduced-motion`.
- **Utilidade Estudantil:** Suporte a **`.ics` (`RRULE:FREQ=WEEKLY`)**, **Transportes & Emergência** (Metro, Comboio, Carris, parques gratuitos, contactos SOS/SIIC e pontos de encontro), deep-links exatos por `id`/código, Módulos M1 (`M1.01–M1.04`) de Sintra e invalidação de cache PWA por `dataHash` (`mapa-iscte-ia-v1.0.0`).

## Atalhos de Teclado

| Atalho | Ação |
| :--- | :--- |
| `Ctrl + K` | Abrir Command Palette |
| `/` | Focar pesquisa rápida |
| `R` | Abrir Planeador de Rotas (`De → Para`) |
| `G` | Alternar Vista Geral do Campus |
| `[` / `]` | Descer / subir piso no edifício |
| `+` / `−` / `0` | Zoom in / out / repor enquadramento |
| `Alt + T` | Alternar tema escuro / claro |
| `Esc` | Fechar modal / limpar seleção |
| `?` | Abrir ajuda de atalhos |

## Desenvolvimento & Validação Local (Fish)

```fish
for f in js/*.js sw.js; node --check $f; end
python3 -m py_compile tools/*.py
python3 tools/build_campus.py --strict
python3 -m http.server 8080
```
