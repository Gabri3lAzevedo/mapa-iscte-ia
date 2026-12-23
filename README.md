# Mapa ISCTE IA

**Demo pública (GitHub Pages):** https://gabri3lazevedo.github.io/mapa-iscte-ia/

Mapa vetorial SVG 2D interativo e instalável como PWA para **ISCTE Lisboa (Cidade Universitária)** e **ISCTE-Sintra**, com Vista Geral clicável por campus, pesquisa fuzzy instantânea, 9 temas (AMOLED por omissão) e motor de navegação **A\*** multi-piso e multi-edifício.

## Funcionalidades Principais

- **Vista Geral → Foco no Edifício:** Arranque na vista global do campus com transição animada GPU ao entrar num edifício, badges de contagem por filtro de sobrevivência e destaque de rotas inter-edifício.
- **Motor A\* Admissível (`js/astar.js`):** Navegação multi-piso e multi-edifício com **Modo Acessível** (evita escadas, usa apenas elevadores/rampas), estimativa de tempo a pé (`1,2 m/s`) e instruções passo a passo.
- **Pesquisa Fuzzy & Command Palette (`Ctrl+K`):** Tolerante a acentos, códigos (`"2E03"`, `"M104"`, `"B400"`, `"Silva Leal"`, `"WC"`, `"micro-ondas"`), navegação por teclado (`↑`/`↓`/`Enter`) e quotas por tipo.
- **Design System (9 Temas + Live Preview):** 6 temas escuros (`Meia-Noite`, `Escuro Slate`, `Nord`, `Dracula`, `Floresta`, `Espresso`) + 3 claros anti-brilho WCAG AA (`Claro Suave`, `Sépia`, `Menta`), acento livre com contraste WCAG dinâmico, modo vidro (`glass-cards`) e sidebar colapsável para carril (`70px`).
- **Horário `.ics` (Fénix+ / Deadliner):** Suporte client-side a eventos recorrentes (`RRULE:FREQ=WEEKLY`) para saltar para a sala da próxima aula.
- **Zero dependências externas / zero APIs pagas:** HTML5, CSS3, Vanilla JS (ES Modules) e compilador determinístico Python 3 stdlib (`tools/build_campus.py`).

## Atalhos de Teclado

| Atalho | Ação |
| :--- | :--- |
| `Ctrl + K` | Abrir Command Palette |
| `/` | Focar pesquisa rápida |
| `Esc` | Fechar modal / limpar seleção |
| `Alt + T` | Alternar tema escuro / claro |
| `Duplo clique` | Repor enquadramento do mapa |
| `?` | Abrir ajuda de atalhos |

## Desenvolvimento Local (Fish)

```fish
python3 tools/build_campus.py
python3 -m http.server 8080
```
