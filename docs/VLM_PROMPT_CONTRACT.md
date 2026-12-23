# Contrato de Ingestão VLM -> `.raw.json` (Mapa ISCTE IA)

O modelo VLM **nunca** gera o grafo final (`nodes`/`edges`). Produz apenas geometria limpa no formato `*.raw.json`, que é depois validada e compilada por `tools/build_campus.py`.

## Prompt Padrão de Extração

```text
Analisa esta planta de piso do ISCTE mantendo o rácio de aspeto exato da imagem (escala onde o lado maior = 1000; origem no canto superior esquerdo).
Devolve EXCLUSIVAMENTE um JSON válido seguindo este contrato:
{
  "meta": {
    "campusId": "sintra | lisboa",
    "buildingId": "<id_edificio>",
    "floorId": "<id_piso>",
    "level": 0,
    "code": "Piso 0",
    "viewBox": { "width": 1000, "height": 700 },
    "metersPerUnit": 0.08,
    "schematic": false
  },
  "outline": [[x,y], ...],
  "courtyards": [],
  "corridors": [
    [[x1,y1], [x2,y2], ...]
  ],
  "rooms": [
    {
      "code": "M1.04",
      "name": "Sala M1.04",
      "type": "classroom | auditorium | lab | library | food | service | office | study",
      "aliases": ["M104"],
      "externalCodes": ["M1.04", "M104"],
      "polygon": [[x,y], ...],
      "doors": [[x,y]],
      "tags": ["power_outlets"]
    }
  ],
  "pois": [
    { "id": "p_wc_1", "name": "WC", "category": "wc | food | microwave | quiet_study | group_study | power_outlets | printer | atm | info", "pos": [x,y], "notes": "", "verified": true }
  ],
  "connectors": [
    { "id": "elev_1", "kind": "elevator | stairs | ramp | bridge | outdoor_link | entrance", "pos": [x,y], "shaftId": "id_coluna_vertical", "accessible": true, "label": "Elevador" }
  ]
}
Regras obrigatórias:
1. Preserva exatamente os códigos visíveis na planta.
2. Cada sala deve ter pelo menos 1 ponto em "doors" virado para o corredor adjacente.
3. Todos os corredores devem formar uma rede contínua ligada aos conectores (escadas/elevadores/entradas).
```
