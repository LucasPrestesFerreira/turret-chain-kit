# Turret Chain Kit

Gerador de **corrente porta-cabos giratória** imprimível em 3D, no estilo da *twisterchain*
da igus, para levar os cabos do chassi até a **torre** de um robô FTC girando nos dois sentidos.
Você ajusta o cubo, o canal e o giro; o programa calcula quantos elos são necessários e o
batente de cada junta, mostra a corrente andando em 3D e gera os STL de todas as peças.

Tudo roda **no navegador de quem usa**: a geometria é calculada localmente (WebAssembly),
nada é enviado a servidor. O site é estático e pode ser hospedado em qualquer lugar.

> *English: browser-based generator of a 3D-printable rotary cable carrier (twisterchain-style)
> for FTC robot turrets: links, base, hub and lid, sized from the turret, the channel and the
> rotation you need. Static site, all geometry runs client-side. Apache 2.0.*

## Como funciona

```
          parede (fixa, presa no chassi)
        ┌──────────────────────────────┐
        │   trecho externo ─────╮      │
        │                       │ U    │   a corrente faz uma curva em U no canal:
        │   ┌──────────┐        │      │   quando o cubo gira, o U anda pela metade
        │   │   cubo   │ ───────╯      │   do ângulo e a corrente passa de um trecho
        │   │  (gira)  │ trecho interno│   para o outro, sem torcer os cabos
        │   └──────────┘               │
        └──────────────────────────────┘
```

O cubo gira com a torre; a parede fica presa no chassi. A corrente sai de uma **âncora fixa**
na parede, corre encostada nela, faz o U e volta enrolada no cubo até a **âncora do cubo**.
Girar o cubo passa corrente de um trecho para o outro.

- Giro total ≈ comprimento útil da corrente × (1/Ri + 1/Ro), em radianos, com Ri e Ro os raios
  da linha de centro da corrente no cubo e na parede.
- Giro máximo ≈ 360° × (1 + Ri/Ro), menos o espaço das âncoras e do U. Com cubo de 80 mm e
  parede de 170 mm dá uns 490°.
- O raio da curva em U é metade da distância entre os dois trechos. Por isso o canal precisa
  ter pelo menos 3× a largura da corrente.

## Peças

| Peça | O que é | Quantas |
|---|---|---|
| **Elo A** | Canal em U com a chapa de baixo um nível acima da do B e as laterais chanfradas nas pontas | (N + 1) / 2 |
| **Elo B** | O mesmo elo com a chapa no nível de baixo; A e B se alternam e as chapas se sobrepõem na junta | (N − 1) / 2 |
| **Base** | Fundo, parede externa, orelhas de fixação, âncora fixa e a saída dos cabos | 1 |
| **Cubo** | Anel que gira com a torre, com ressaltos para os parafusos e a âncora do cubo com janela para dentro | 1 |
| **Tampa** | Fecha o canal por cima e segura a corrente deitada; usa os mesmos parafusos da base | 1 |

A corrente sempre tem um número **ímpar** de elos: começa e termina num elo A.
O ZIP traz cada peça já virada para a mesa, um STL com **todos os elos numa mesa**, a lista
de compras e a montagem (`LEIA-ME.txt`) e os parâmetros usados (`parametros.json`).

## Modos

- **Iniciante**: só as medidas que mudam o projeto (cubo, parede, giro, saída, largura,
  altura e passo da corrente) e escolhas prontas para pino, parafuso e bico. O resto fica no
  padrão.
- **Pro**: todos os parâmetros em faixas: espessuras, folgas, círculo de furos do cubo,
  ângulos dos furos, folga dos batentes, densidade do material.

A lista de **cabos** (quantidade e diâmetro externo) vale para os dois modos: o programa
confere se cabem no vão da corrente e quanto do vão ocupam.

## Regras que o gerador segue

- O número de elos é o menor que alcança o giro pedido. Se o giro pedido passa do possível
  com aquele canal, o programa usa o máximo e avisa.
- Cada junta tem **batentes nos dois sentidos**: as pontas das laterais são cortadas em planos
  que passam pelo pino, então no ângulo-limite as faces encostam inteiras. O lado de dentro
  do U trava no ângulo da curva em U, o outro no ângulo do enrolamento no cubo, mais a folga
  dos batentes.
- O círculo dos pinos no cubo é afastado o bastante para o meio de cada elo reto não raspar
  no cubo, e o da parede tem folga de 0,3 mm.
- Nenhuma peça precisa de suporte: elos impressos com a chapa na mesa, abas com chanfro de
  45°, rebaixos dos pinos a 45°. A janela do cubo é uma ponte curta.
- Os testes conferem, para várias medidas, que a corrente fecha em todo o giro, que nenhum
  elo encosta na base, no cubo ou em outro elo, que as juntas só travam depois do ângulo
  calculado e que os elos não têm balanço além de 45°.
- Quando algo não cabe (canal estreito, passo grande para o U, cabo grosso), o painel explica
  o que mudar e as peças não são geradas.

### Impressão e montagem

1. Imprima uns três elos primeiro (PETG ou nylon; PLA serve para testar) e confira a folga da
   junta e do pino.
2. Monte a corrente na ordem A, B, A, B…: a chapa do A fica por cima da do B. Pino de
   filamento de 1,75 mm cortado com ~1 mm a mais, com as pontas derretidas no ferro de solda
   (ou parafuso M2 com porca).
3. Prenda o último elo (A) na âncora do cubo, coloque o cubo com a corrente dentro da base e
   prenda o primeiro elo (A) na âncora fixa pelo furo de baixo da base.
4. Passe os cabos por cima, entre as abas, entrando pela saída da parede e saindo pela janela
   do cubo. Prefira cabos com capa trançada: eles não escapam pelos vãos das laterais.
5. Deixe a torre no meio do curso (θ = 0) e feche a tampa. Os parafusos longos atravessam
   tampa, parede e base até o chassi. Limite o giro no software da torre à faixa mostrada.

## Rodar localmente

**Windows:** baixe o projeto (*Code → Download ZIP*), extraia e dê dois cliques em
`abrir.cmd`. Ele liga um servidor local e abre o navegador; feche a janela do servidor para
parar.

Abrir o `index.html` direto (dois cliques nele) **não funciona**: o navegador bloqueia
módulos e WebAssembly vindos do disco. Em outros sistemas, use qualquer servidor estático:

```bash
python -m http.server 5173
# ou
npx serve .
```

No Windows sem Node nem Python:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools/serve.ps1 -Port 5173
```

Depois abra `http://localhost:5173/`. Os testes ficam em `http://localhost:5173/tests/`.

## Publicar

Como é tudo estático, basta servir a pasta. No GitHub Pages: *Settings → Pages → Deploy from
a branch → main / root*.

## Estrutura

```
index.html, styles.css   página e estilo
src/main.js              estado, painéis, worker, animação do giro, downloads
src/ui.js                painéis gerados a partir das definições de campo
src/viewer.js            prévia 3D (three.js)
src/worker.js            geração fora da thread principal
src/stl.js, src/zip.js   escrita de STL binário e do ZIP
src/core/config.js       campos, faixas por modo e valores padrão
src/core/design.js       raios, ângulos dos batentes, número de elos, faixa de giro, avisos
src/core/path.js         posição de cada elo para um ângulo da torre
src/geometry/            uma função por peça + wrapper do manifold-3d
tests/                   testes que rodam no navegador
tools/serve.ps1          servidor local para Windows
```

As faixas de cada campo e o que aparece em cada modo ficam em
[`src/core/config.js`](src/core/config.js). A interface é montada a partir dali.

## Dependências

Carregadas de CDN (jsDelivr) em versões fixas:

- [manifold-3d](https://github.com/elalish/manifold) 3.5.5 — operações booleanas robustas
  em WebAssembly (Apache 2.0)
- [three.js](https://threejs.org) 0.170.0 — prévia 3D (MIT)

## Próximos passos

- Pino impresso com trava, para montar sem filamento nem ferro de solda.
- Batente mecânico de várias voltas e suporte para o sensor de zero da torre (ímã ou fim de
  curso).
- Exportar STEP para montar no Onshape.
- Peça de teste de folga (dois elos e um pino) para calibrar a impressora antes da corrente.

## Licença

[Apache 2.0](LICENSE).
