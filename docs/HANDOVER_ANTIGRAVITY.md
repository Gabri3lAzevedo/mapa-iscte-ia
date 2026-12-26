# Handover Técnico Completo — Mapa ISCTE IA (v0.1 → v0.5)

- **Autor:** Gabriel Martim Maia Azevedo (1.º ano LTDIA, ISCTE-Sintra)
- **Repositório local:** `"/home/gabriel/OneDrive/!Iscte Sintra/zExtra e Projetos (uni)/Mapa ISCTE/"`
- **Repositório GitHub:** `"https://github.com/Gabri3lAzevedo/mapa-iscte-ia"`
- **URL Público (GitHub Pages):** `"https://gabri3lazevedo.github.io/mapa-iscte-ia/"`
- **Ambiente:** CachyOS Linux (Arch, KDE Plasma Wayland, Fish shell — usar sempre aspas duplas em caminhos com espaços ou parênteses).
- **Stack obrigatória:** Zero APIs pagas; HTML5, CSS3, Vanilla JS (ES Modules, zero frameworks/bundlers), SVG 2D vetorial leve, PWA instalável mobile-first.

---

## 1. Histórico Exato do Que Já Foi Feito

| Versão | Resumo Técnico |
| :--- | :--- |
| **v0.1** | Arquitetura multi-campus (`Lisboa` + `Sintra`), compilador determinístico `tools/build_campus.py` (`sources/*.raw.json` → `data/campuses/*.json` + `data/manifest.json`), motor `js/astar.js` multi-piso/multi-edifício com admissibilidade validada ($h \le h^*$), pesquisa fuzzy (`js/search.js`), calibrador offline (`tools/calibrator.html`), 12 pisos base de Lisboa + 5 esquemáticos + 5 pisos esquemáticos de Sintra. |
| **v0.2** | Design System com 9 temas (`amoled`, `dark`, `nord`, `dracula`, `forest`, `espresso`, `light`, `sepia`, `mint`), 6 acentos + cor livre, sidebar `264px` colapsável para carril `70px`, Command Palette (`Ctrl+K`), favoritos com Pointer Events + FLIP, Vista Geral do campus e remoção de pop-ups nativos (`alert`/`prompt`/`confirm`). |
| **v0.3** | Correção de layout `100dvh` (`minmax(0, 1fr)`), reescrita da câmara SVG 1:1 (`preserveAspectRatio="none"` + zoom ancorado ao cursor), correção de cliques em salas (`setPointerCapture` apenas após arrasto > 4px) e modal de Definições em 3 colunas com Live Preview inspirado no `"AI Center"`. |
| **v0.4** | Vista Geral como ecrã inicial com transição GPU em 2 fases ao entrar/sair de edifícios, badges de contagem por edifício nos filtros, expansão `RRULE:FREQ=WEEKLY` no parser `.ics`, navegação por teclado na pesquisa inline, Service Worker `Network-First` para app-shell e configuração CI do GitHub Pages. |
| **v0.5** | Planeador de Rotas direto `"De → Para"` (atalho `R`), motor `"Mais Próximo"` via A* multi-alvo (`findNearestEntity`), histórico `"Visitados Recentemente"`, rótulos adaptativos com rotação automática em salas estreitas, ícones 100% SVG monocromáticos, tooltip de hover, legenda colapsável e correção de toasts/contraste. |

---

## 2. Arquitetura Atual do Repositório

```text
Mapa ISCTE/
├── index.html                        # Shell da PWA + anti-FOUC no <head>
├── manifest.webmanifest              # Metadados PWA
├── sw.js                             # Service Worker (mapa-iscte-ia-v0.5.0)
├── .github/workflows/deploy-pages.yml# CI: node --check -> build_campus.py -> deploy _site/
├── css/
│   ├── tokens.css                    # 9 temas, acentos, vidro, raios, curvas GPU, reduced-motion
│   ├── layout.css                    # Sidebar 264px / carril 70px, Container Queries, mobile bar
│   └── map.css                       # Estilos SVG, corredores, POIs, rota animada, overview
├── js/
│   ├── main.js                       # Estado global, eventos, rotas, planeador, deep-links
│   ├── store.js                      # Lazy load por campus, preferências, favoritos, .ics RRULE
│   ├── theme.js                      # Motor dos 9 temas, contrastes WCAG, themeDraft reversível
│   ├── mapRenderer.js                # Câmara SVG 1:1, pan/zoom/pinch, Vista Geral, transições GPU
│   ├── astar.js                      # Motor A* multi-piso/multi-edifício + findNearestEntity
│   ├── search.js                     # Pesquisa fuzzy sem acentos + aliases + externalCodes
│   └── ui.js                         # Modais, Command Palette, Planeador De->Para, toasts, FLIP
├── sources/                          # Fontes JSON editáveis (1 ficheiro por piso + campus.meta.json)
│   ├── lisboa/                       # 4 edifícios, 17 pisos (486 salas, 52 POIs)
│   └── sintra/                       # 2 edifícios (BNU + Palacete), 5 pisos (14 salas, 7 POIs)
├── data/                             # Artefactos compilados (gerados por tools/build_campus.py)
│   ├── manifest.json
│   └── campuses/{lisboa,sintra}.json
├── sources_raw/                      # GITIGNORED: PDFs, fotos de emergência, prints Google Maps
├── docs/
│   ├── VLM_PROMPT_CONTRACT.md        # Contrato de extração VLM -> *.raw.json
│   ├── HANDOVER_ANTIGRAVITY.md       # Este documento
│   └── PROMPT_ANTIGRAVITY.md         # Prompt de arranque para o Antigravity
└── tools/
    ├── build_campus.py               # Compilador stdlib: snap portas->corredores + BFS + auditoria A*
    └── calibrator.html               # Editor visual local para ajustar polígonos sobre imagem
```

---

## 3. Pontos Fracos Atuais (Onde o Antigravity Deve Atacar)

1. **Qualidade Visual e Geométrica das Plantas SVG:**
   - As plantas atuais são aproximações retangulares/esquemáticas geradas sem traçado fino sobre as imagens reais. Faltam detalhes arquiteturais limpos (paredes exteriores com espessura real, escadarias desenhadas, bancos/pátios, zonas verdes, ruas envolventes e entradas reais) para parecer um mapa vetorial profissional (estilo Apple Maps / Google Indoor / Mappedin) em vez de blocos básicos.
   - Os pisos do **Edifício 2** (paredes oblíquas), **Edifício 3 / Ala Autónoma** (corredor angular) e **Edifício 4** precisam de calibração geométrica rigorosa cruzando as plantas oficiais e capturas em `sources_raw/`.
   - A **Vista Geral** de Lisboa e Sintra precisa de ser redesenhada com fidelidade real às capturas de satélite/Google Maps (ruas, acessos pedonais, Praça Central, Pátio 1, Executive Education, estacionamento e pontos de referência).
2. **UI/UX e Acabamento de Produto:**
   - Apesar de ter a estrutura base de 9 temas e sidebar estilo `"AI Center"`, a apresentação visual do workspace, painéis de detalhe de sala, cartões de rota passo a passo e micro-interações ainda está crua e pouco refinada.
   - Falta melhorar a hierarquia visual do mapa (camadas de detalhe por nível de zoom — *Level of Detail* / LOD: mostrar apenas nomes de alas/auditórios a zoom baixo e códigos de todas as salas a zoom alto).
3. **Cruzamento de Fontes (`sources_raw/`):**
   - O utilizador vai depositar em `sources_raw/` todas as capturas de referência (`iscte-mapa.vercel.app`), `Guia_Acolhimento.pdf`, capturas Google Maps/Satélite e, em fevereiro, fotos das plantas de emergência do ISCTE-Sintra.
   - Todas as alterações de dados devem passar por `sources/<campus>/` e ser sempre compiladas e auditadas via `python3 tools/build_campus.py` (garantindo BFS 100% conexo e 0 violações de admissibilidade $h \le h^*$).
4. **CI / GitHub Pages:**
   - O deploy da v0.5 falhou no passo `Deploy to GitHub Pages` (causa provável: `cancel-in-progress: true` ou erro transitório). Foi corrigido para `cancel-in-progress: false` no workflow.

---

## 4. Regras Obrigatórias para Qualquer Edição

- **Zero dependências pagas ou bundlers pesados** (manter ES Modules puros + Python 3 stdlib em `tools/`).
- **Zero pop-ups nativos** (`alert`, `confirm`, `prompt`).
- **Animações 100% GPU** (`transform` e `opacity`), todos os `:hover` dentro de `@media (hover: hover) and (pointer: fine)`, e respeito estrito por `prefers-reduced-motion: reduce` + `html[data-motion="reduced"]`.
- **Nunca alterar `data/campuses/*.json` à mão** — editar sempre `sources/` e correr `python3 tools/build_campus.py`.
- **Validação obrigatória após edições:** `node --check js/*.js sw.js`, `python3 -m py_compile tools/*.py` e `python3 tools/build_campus.py`.
- **Deploy público limpo:** Nunca expor `sources_raw/`, `tools/`, `sources/`, `.claude/`, `upgrade_*.py` ou `instalar_*.py` no artefacto do GitHub Pages.
