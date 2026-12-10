# Turret Chain Kit

<p align="center">
  <a href="https://lucasprestesferreira.github.io/turret-chain-kit/">
    <img src="assets/botao-abrir.svg" alt="Abrir o gerador no navegador" width="640">
  </a>
</p>

<p align="center"><a href="https://lucasprestesferreira.github.io/turret-chain-kit/">https://lucasprestesferreira.github.io/turret-chain-kit/</a></p>

Gerador de **corrente porta-cabos giratória** imprimível em 3D, no estilo da *twisterchain*
da igus, para levar os cabos do chassi até a **torre** de um robô FTC girando nos dois sentidos.
Você ajusta o cubo, o canal e o giro; o programa calcula quantos elos são necessários e o
batente de cada junta, mostra a corrente andando em 3D e gera **arquivos STEP** (sólidos
exatos) de todas as peças. Os elos são todos iguais e têm o **pino impresso**: um elo entra no
outro com um clique, sem pino de metal nem ferro de solda.

Tudo roda **no navegador de quem usa**: a geometria é calculada localmente com o OpenCascade
(o mesmo núcleo de CAD do FreeCAD, em WebAssembly), nada é enviado a servidor. O site é
estático e pode ser hospedado em qualquer lugar.

> *English: browser-based generator of a 3D-printable rotary cable carrier (twisterchain-style)
> for FTC robot turrets. Identical snap-together links with printed pins, chain ends, base, hub
> and lid, exported as STEP solids (OpenCascade in WebAssembly). Static site, all geometry runs
> client-side. Apache 2.0.*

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

O cubo gira com a torre; a parede fica presa no chassi. A corrente sai da **ponta fixa**
parafusada na parede, corre encostada nela, faz o U e volta enrolada no cubo até a **ponta do
cubo**.
Girar o cubo passa corrente de um trecho para o outro.

- Giro total ≈ comprimento útil da corrente × (1/Ri + 1/Ro), em radianos, com Ri e Ro os raios
  da linha de centro da corrente no cubo e na parede.
- Giro máximo ≈ 360° × (1 + Ri/Ro), menos o espaço das pontas e do U. Com cubo de 80 mm e
  parede de 170 mm dá uns 490°.
- O raio da curva em U é metade da distância entre os dois trechos. Por isso o canal precisa
  ter pelo menos 3× a largura da corrente.

## Peças

| Peça | O que é | Quantas |
|---|---|---|
| **Elo** | Tubo fechado (chapa em cima, chapa embaixo e duas laterais). Atrás tem a língua com um pino impresso para cima e outro para baixo; na frente, a boca redonda com uma fenda em forma de buraco de fechadura | N, todos iguais |
| **Ponta fixa** | Continua a corrente encostada na parede. Recebe o primeiro elo, tem uma janela para os fios saírem pela parede e um bloco com 2 furos para M3 | 1 |
| **Ponta do cubo** | Continua a corrente em volta do cubo. Entra no último elo, tem uma janela para os fios entrarem no cubo e um bloco com 2 furos para M3 | 1 |
| **Base** | Fundo, parede externa, orelhas de fixação, a saída dos fios (aberta em cima) e os furos da ponta fixa | 1 |
| **Cubo** | Anel que gira com a torre, com ressaltos para os parafusos, a janela dos fios e os furos da ponta do cubo | 1 |
| **Tampa** | Fecha o canal por cima e segura a corrente deitada; usa os mesmos parafusos da base | 1 |

O ZIP traz o **teste do clique**, um STEP de cada peça já virada para a mesa, um STEP com
**todos os elos numa mesa**, o **conjunto montado** (para colocar no CAD do robô: Onshape, Fusion, SolidWorks), a
lista de compras e a montagem (`LEIA-ME.txt`) e os parâmetros usados (`parametros.json`).
Bambu Studio, OrcaSlicer e PrusaSlicer abrem STEP direto.

### O encaixe com clique

O pino de cada elo entra pela fenda da boca do elo anterior. A fenda é mais estreita que o
pino (0,2 a 0,6 mm, conforme o tamanho e o aperto escolhido). Em volta do furo, um rasgo em
arco solta um anel com dois braços, que abrem quando o pino passa e fecham atrás dele.
Depois do clique o pino gira folgado no furo, com 0,2 mm de folga no raio, e nada fica
forçado. Não há chapa para dobrar nem pino para cortar.

A fenda e o rasgo são **girados para o lado que dobra mais** (uns 33° a 38°, sempre dentro
do batente). A boca continua redonda e inteira. Assim o elo, impresso deitado de lado, não
tem nada começando no ar, e o fatiador não pede suporte. Para montar, dobre o elo novo para
esse lado, quase até o batente, e empurre.

Esse desenho saiu de um [estudo com elementos finitos e fatiamento](tools/estudo-encaixe/README.md)
que comparou várias formas de encaixe, pela força do clique e pelo jeito de imprimir. Como cada
impressora erra um pouco diferente, o site tem o **teste do clique**: 3 elos com aperto
suave, normal e firme (1, 2 e 3 pontos em cima). Imprima ele primeiro e escolha o aperto em
"Aperto do clique".

## O que você ajusta

Na tela principal:

- **Diâmetro do cubo**: a peça que gira junto com a torre.
- **Diâmetro da parede**: a parede fixa no chassi, em volta do cubo.
- **Quanto a torre gira**: de uma ponta à outra (400° = 200° para cada lado).
- **Saída dos fios**: gira a ponta fixa na parede, para a saída ficar virada para onde os fios
  seguem no robô.
- **Tamanho da corrente**: pequena, média ou grande. Maior cabe mais fio, mas precisa de mais
  espaço entre o cubo e a parede.
- **Aperto do clique** e **folga das juntas**: escolha com o teste do clique (junta dura →
  folgada; bamba → justa).
- **Fios**: a lista do que sobe pela torre (servo, motor, encoder, sensor, USB, fio solto ou
  um diâmetro qualquer). O site mostra quanto do vão eles ocupam e avisa se não cabem.

Em **Avançado** (fechado):

- **Peças**: tudo, ou só a corrente e as pontas, para quem faz o suporte no CAD do robô.
- **Meio do giro**: desloca a faixa (por exemplo, de −110° a +290° em vez de ±200°). O 0°
  sempre fica dentro dela.
- **Altura da corrente**: de −4 a +12 mm em relação ao tamanho escolhido, para caber mais fio.

O resto (espessuras, batentes, furos de fixação) usa valores padrão, que ficam em
[`src/core/config.js`](src/core/config.js).

## Regras que o gerador segue

- O número de elos é o menor que alcança o giro pedido. Se o giro pedido passa do possível
  com aquele canal, o programa usa o máximo e avisa.
- Cada junta tem **batentes nos dois sentidos**: as pontas das laterais são cortadas em planos
  que passam pelo pino, então no ângulo-limite as faces encostam inteiras. O lado de dentro
  do U trava no ângulo da curva em U, o outro no ângulo do enrolamento no cubo, mais a folga
  dos batentes.
- O círculo dos pinos no cubo é afastado o bastante para o meio de cada elo reto não raspar
  no cubo, e o da parede tem folga de 0,3 mm.
- **Nenhuma peça precisa de suporte.**
  - **Os elos imprimem deitados de lado.** As chapas ficam em pé e o pino sai na horizontal,
    curto. O clique foi ajustado para essa posição: a fenda e o rasgo giram para cima, e um
    cantinho em frente à boca do rasgo é cortado reto. Assim os braços nascem da raiz e o
    lábio em cima da fenda nasce do arco do furo.
  - **As pontas imprimem em pé**, sobre o bloco dos parafusos. A fenda da ponta fixa fica
    quase na vertical e é reta.
  - **Os testes fatiam essas peças** e falham se algo começar no ar.
- **Arredondado só onde ajuda.**
  - **No clique (elo e ponta fixa):** as pontas dos dois braços, por onde o pino começa a
    empurrar; as pontas da chapa do outro lado do rasgo; as duas quinas de fora da entrada;
    e as pontas do rasgo, que são a raiz dos braços. Um teste confere cada uma, nos três
    tamanhos.
  - **Nos fios:** os degraus por onde eles passam em cada junta e as bordas das janelas de
    saída.
  - **No resto:** os cantos entre as orelhas e a parede, onde os parafusos apertam, e as
    bordas de cima da tampa e do cubo.
  - **Chanfro em vez de arredondado** numa borda que vira "teto" na impressão, como a borda
    de cima das janelas das pontas, e nas bordas que encostam na mesa, porque arredondado
    embaixo vira balanço.
  - **Ficam vivos de propósito:**
    - as faces dos batentes, que têm que encostar inteiras;
    - os cantos onde a fenda encontra o furo, que são o que segura o pino;
    - o furo do pino.
  - A raiz do pino tem um cone de reforço.
- Os testes conferem, para várias medidas, que a corrente fecha em todo o giro, que nenhum
  elo encosta na base, no cubo, nas pontas ou em outro elo, que as juntas só travam depois do
  ângulo calculado, que ao empurrar um elo no outro só o pino aperta a fenda, que nada nas
  peças impressas começa no ar e que cada peça sai como um sólido válido.
- Quando algo não cabe, o painel explica o que mudar e as peças não são geradas.

### Impressão e montagem

1. Imprima o **teste do clique** primeiro, em PETG (PLA serve, mas é mais quebradiço; nele
   prefira o aperto suave). Elos com camada de 0,12 a 0,16 mm, 3 perímetros, sem suporte.
   Empurre o pino de um elo na boca de cada um dos três e escolha no site o aperto que deu um
   clique nítido sem forçar e girou solto depois. Ligue a compensação de "pé de elefante" do
   fatiador (0,1 a 0,15 mm) e deixe os suportes **desligados**.
2. Passe os fios por dentro dos elos, como contas num colar, todos virados para o mesmo lado.
3. Comece pela ponta fixa: empurre o pino do primeiro elo na boca dela até dar o clique, e assim
   por diante. Cada elo novo entra **dobrado para o lado que dobra mais**, quase até o batente,
   empurrado no sentido dele. Na ponta fixa a fenda é reta: o primeiro elo entra reto.
   Termine encaixando a ponta do cubo no último elo.
4. Parafuse a ponta fixa na parede da base (2 × M3 × 8 por fora) e a ponta do cubo no cubo
   (2 × M3 × 8 por dentro). Os fios saem pela janela da parede e entram pela janela do cubo.
5. Deixe a torre no meio do curso (θ = 0) e feche a tampa. Os parafusos longos atravessam
   tampa, parede e base até o chassi. Limite o giro no software da torre à faixa mostrada.

Para soltar um elo, dobre a junta até o batente maior e puxe no sentido da fenda, ou abra os
braços com uma chave de fenda pequena.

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
src/zip.js               escrita do ZIP
src/core/config.js       campos da tela, tamanhos de corrente e valores padrão
src/core/design.js       raios, ângulos dos batentes, número de elos, faixa de giro, avisos
src/core/path.js         posição de cada elo para um ângulo da torre
src/geometry/            uma função por peça (elo, pontas, base, cubo, tampa), a junta
                         com o clique, ajudantes do OpenCascade e a exportação STEP
tests/                   testes que rodam no navegador
tools/serve.ps1          servidor local para Windows
tools/estudo-encaixe/    estudo do clique com elementos finitos (Python)
```

Os campos da tela e os valores padrão ficam em [`src/core/config.js`](src/core/config.js).
A interface é montada a partir dali.

## Dependências

Carregadas de CDN em versões fixas:

- [replicad](https://replicad.xyz) 1.2.2 (jsDelivr) — camada sobre o OpenCascade para criar
  sólidos e exportar STEP (MIT)
- [replicad-opencascadejs](https://github.com/sgenoud/replicad) 1.2.1 (unpkg) — o
  [OpenCascade](https://dev.opencascade.org) compilado para WebAssembly (LGPL 2.1). O arquivo
  `.wasm` tem uns 23 MB e passa do limite do jsDelivr, por isso vem do unpkg; o navegador
  guarda em cache depois da primeira vez.
- [three.js](https://threejs.org) 0.170.0 (jsDelivr) — prévia 3D (MIT)

## Próximos passos

- Batente mecânico de várias voltas e suporte para o sensor de zero da torre (ímã ou fim de
  curso).

## Licença

[Apache 2.0](LICENSE).
