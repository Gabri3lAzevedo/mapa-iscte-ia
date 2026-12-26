# Mapa ISCTE IA (`v1.1`)

**Demo pública (GitHub Pages):** https://gabri3lazevedo.github.io/mapa-iscte-ia/

Mapa vetorial SVG 2D interativo e instalável como PWA para **ISCTE Lisboa (Cidade Universitária)** e **ISCTE-Sintra** (BNU, Módulos M1 e Palacete), com Vista Geral data-driven, pesquisa fuzzy instantânea, 9 temas (AMOLED por omissão) e navegação **A\*** multi-piso e multi-edifício.

## Destaques da v1.1

- **ISCTE-Sintra com Polígonos Reais OpenStreetMap:** Contornos projetados à escala em metros a partir de `way/1573363533` (perímetro do campus), `way/1573363525` (**BNU**, 128,8 m²), `way/1573363521` (**Palacete**, 401,3 m²), **Módulos M1** atrás do BNU, `Av. Heliodoro Salgado` e `Largo Afonso de Albuquerque` (cache local em `sources_raw/sintra/osm_footprint.json` via `tools/fetch_osm_sintra.py`).
- **Inventário Oficial de Sintra (Gestor de Eventos Iscte):** Integrados os **4 pisos do BNU** (`-1.01`, `-1.02`, `0.01`, `1.02`, `1.03`, `2.02`, `2.03`, `2.04`, `Espaço Convívio` + espaços do Guia), os **Módulos M1** (`M1.01–M1.04`, 60/40/40/40 lug.) e os **5 pisos do Palacete** (`Piso 0` do Guia + `P1.02`, `P1.03`, `P1.06–P1.09`, `P2.02`, `P2.03`, `P3.03`, `P3.04`, `P4.03`, `P4.04`), com propagação opcional de `capacity` e `areaM2` (`tabular-nums`) no cartão de detalhe e tooltips.
- **Cartografia Vetorial & Rotas A\* Interativas (`v1.0`):** Envolvente exterior reforçada vs divisórias finas, corredores com *casing* duplo, `<pattern>` SVG leves, paleta contida nos 9 temas WCAG AA, ícones 100% SVG monocromáticos, LOD real em 3 níveis, escala métrica dinâmica, **pílulas vetoriais clicáveis de transferência** diretamente no SVG (`↑ Piso 4`, `→ Ed. 2`) e cache PWA versionado por `dataHash` (`mapa-iscte-ia-v1.1.0`).
- **Utilidade Estudantil:** Horário `.ics` (`RRULE:FREQ=WEEKLY`), painel **Transportes & Emergência** (incluindo nota sobre o antigo NewsMuseum), deep-links exatos e mobile-first (`390×844` com zero overflow).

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
python3 tools/fetch_osm_sintra.py
for f in js/*.js sw.js; node --check $f; end
python3 -m py_compile tools/*.py
python3 tools/build_campus.py --strict
python3 -m http.server 8080
```
