# Turret Chain Kit

<p align="center">
  <a href="https://lucasprestesferreira.github.io/turret-chain-kit/"><img src="https://img.shields.io/badge/abrir-no%20navegador-f0a63a?style=flat-square" alt="Abrir no navegador"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licen%C3%A7a-Apache%202.0-3aa0a8?style=flat-square" alt="Licença Apache 2.0"></a>
  <img src="https://img.shields.io/badge/exporta-STEP-6b7280?style=flat-square" alt="Exporta STEP">
  <img src="https://img.shields.io/badge/roda-100%25%20no%20navegador-6b7280?style=flat-square" alt="Roda 100% no navegador">
  <img src="https://img.shields.io/badge/idioma-PT%20%C2%B7%20EN-6b7280?style=flat-square" alt="Português e inglês">
</p>

<p align="center">
  <a href="https://lucasprestesferreira.github.io/turret-chain-kit/">
    <img src="assets/botao-abrir.svg" alt="Abrir o gerador no navegador" width="640">
  </a>
</p>

<p align="center"><a href="https://lucasprestesferreira.github.io/turret-chain-kit/">https://lucasprestesferreira.github.io/turret-chain-kit/</a> · <a href="#english">English</a></p>

<p align="center">
  <a href="https://lucasprestesferreira.github.io/turret-chain-kit/"><img src="assets/tela.jpg" alt="O gerador: as medidas à esquerda, a corrente girando no canal à direita" width="900"></a>
</p>

Gerador de **corrente porta-cabos giratória** (*turret chain*) imprimível em 3D, de pequena a
industrial: leva os cabos de uma base fixa até uma torre que gira nos dois sentidos, sem torcer
os fios. Você escolhe a torre (diâmetro interno, raio de curvatura, giro) e a corrente (tamanho
interno, separadores, parede, aperto do clique, parafusos); o programa calcula o passo dos elos, quantos elos
são necessários e o batente de cada junta, mostra a corrente andando em 3D e gera **arquivos
STEP** (sólidos exatos) do elo e das duas pontas. Os elos são todos iguais e têm o **pino
impresso**: um elo entra no outro com um clique, sem pino de metal.

Cada medida só vai até onde dá para montar e imprimir: os limites de uma dependem das outras,
e o que passa do limite volta para ele, com um aviso dizendo por quê.

Tudo roda **no navegador de quem usa**: a geometria é calculada localmente com o OpenCascade
(o mesmo núcleo de CAD do FreeCAD, em WebAssembly), nada é enviado a servidor. O site é
estático e pode ser hospedado em qualquer lugar. A página está em **português e inglês** (botão
PT/EN no alto); o `LEIA-ME.txt` do ZIP e os nomes dos arquivos seguem o idioma escolhido.

**Nesta página:** [Como funciona](#como-funciona) · [Peças](#peças) ·
[O encaixe com clique](#o-encaixe-com-clique) · [O que você ajusta](#o-que-você-ajusta) ·
[Regras](#regras-que-o-gerador-segue) · [Impressão e montagem](#impressão-e-montagem) ·
[Rodar localmente](#rodar-localmente) · [Estrutura](#estrutura) · [English](#english)

## Como funciona

```
          parede (fixa)
        ┌──────────────────────────────┐
        │   trecho externo ─────╮      │
        │                       │ U    │   a corrente faz uma curva em U no canal:
        │   ┌──────────┐        │      │   quando o cubo gira, o U anda pela metade
        │   │   cubo   │ ───────╯      │   do ângulo e a corrente passa de um trecho
        │   │  (gira)  │ trecho interno│   para o outro, sem torcer os cabos
        │   └──────────┘               │
        └──────────────────────────────┘
```

O cubo gira com a torre; a parede fica parada. A corrente sai da **ponta fixa**, parafusada
na parede, corre encostada nela, faz o U e volta enrolada no cubo até a **ponta do cubo**.
Girar o cubo passa corrente de um trecho para o outro. Cubo e parede são peças suas (do robô,
da máquina); o site mostra os dois transparentes e diz as medidas.

- O **raio de curvatura** é o raio do U, medido no meio da corrente (no eixo dos pinos). A
  parede fica a 2 raios do trecho interno, mais meia corrente: Ø parede ≈ Ø cubo + 4 × raio +
  largura da corrente, um pouco mais por causa dos elos retos.
- Giro total ≈ comprimento útil da corrente × (1/Ri + 1/Ro), em radianos, com Ri e Ro os raios
  da linha de centro da corrente no cubo e na parede.
- Giro máximo ≈ (1 + Ri/Ro) × (uma volta menos o espaço das pontas e do U). Cubo grande e raio
  pequeno chegam perto de 700°; cubo pequeno e raio grande, bem menos.

## Peças

<p align="center">
  <img src="assets/elo.jpg" alt="Um elo de perto: atrás a língua com o pino impresso, na frente a boca com a fenda e os dois braços do clique" width="460">
  <br><sub>Um elo, no botão "Ver um elo": atrás a língua com o pino impresso; na frente, a boca com a fenda e os braços do clique.</sub>
</p>

| Peça | O que é | Quantas |
|---|---|---|
| **Elo** | Tubo fechado (chapa em cima, chapa embaixo e duas laterais). Atrás tem a língua com um pino impresso para cima e outro para baixo; na frente, a boca redonda com uma fenda em forma de buraco de fechadura | N, todos iguais |
| **Ponta fixa** | Continua a corrente encostada na parede. Recebe o primeiro elo, tem uma janela para os fios saírem pela parede e um bloco com 1 ou 2 furos para parafuso | 1 |
| **Ponta do cubo** | Continua a corrente em volta do cubo. Entra no último elo, tem uma janela para os fios entrarem no cubo e um bloco com 1 ou 2 furos para parafuso | 1 |

Os parafusos entram **por dentro do canal**, atravessam o bloco da ponta e rosqueiam na sua
parede ou no seu cubo. A cabeça fica abaixo da face: num rebaixo (cabeça cilíndrica, allen) ou
num escareado de 90° (cabeça chata). Os furos são em gota, com o teto em ponta (45°) para
cima, porque as pontas imprimem deitadas, como aparecem na prévia, e os furos ficam na
horizontal.

O ZIP traz o **teste do clique**, um STEP de cada peça já virada para a mesa, **todos os elos
lado a lado** (até 100 elos), o **conjunto montado** (para colocar no seu CAD: Onshape, Fusion,
SolidWorks), a lista de compras e a montagem (`LEIA-ME.txt`, ou `README.txt` em inglês) e os
parâmetros usados (`parametros.json`). Bambu Studio, OrcaSlicer e PrusaSlicer abrem STEP direto. O botão **Ver um
elo** mostra só um elo, grande, para examinar o encaixe.

### O encaixe com clique

O pino de cada elo entra pela fenda da boca do elo anterior. A fenda é mais estreita que o
pino (16%, 22% ou 28% do raio do pino, conforme o aperto). Em volta do furo, um rasgo em arco
solta um anel com dois braços, que abrem quando o pino passa e fecham atrás dele. Depois do
clique o pino gira folgado no furo e nada fica forçado.

A fenda e o rasgo são **girados uns 30° a 40° para o lado que dobra mais**. Assim o elo,
impresso deitado de lado, não tem nada começando no ar. Para montar, dobre o elo novo para esse
lado até o batente e empurre o pino **na direção da fenda** (ela pode ser mais inclinada que o
batente: no caminho, só o pino encosta). Na **ponta fixa**, que imprime deitada, a fenda é reta
(aponta ao longo da corrente) e o primeiro elo entra reto.

Tudo no encaixe cresce com a corrente: o pino acompanha a largura interna, os braços e o rasgo
acompanham o pino, e as folgas crescem devagar (peça grande encolhe e empena mais). Em elos
grandes, o rasgo do braço de baixo é um pouco mais curto, para o fundo do braço não ficar
pendurado na impressão.

Esse desenho saiu de um [estudo com elementos finitos e fatiamento](tools/estudo-encaixe/README.md)
que comparou várias formas de encaixe, pela força do clique e pelo jeito de imprimir. Como cada
impressora erra um pouco diferente, o site tem o **teste do clique**: 3 elos com aperto
suave, normal e firme (1, 2 e 3 pontos em cima). Imprima ele primeiro e escolha o aperto em
"Aperto do clique".

## O que você ajusta

| Medida | O que é | O que limita |
|---|---|---|
| **Diâmetro interno** | Do cubo, a parte que gira com a torre (10 a 3000 mm) | Mínimo: o dobro do menor raio da corrente, a ponta do cubo não dá mais que 75° de volta nele e as juntas não dobram mais que 30° em volta dele. Máximo: meia volta com no máximo 250 elos |
| **Raio de curvatura** | Do U, no meio da corrente | Mínimo: cada junta dobra no máximo 30° (a curva em U fica redonda, com 7 elos ou mais, e as laterais fechadas). Máximo: metade do diâmetro interno (senão a parede fica desproporcional ao cubo), e a torre ainda tem que girar meia volta |
| **Quanto a torre gira** | De 0° até esse valor. Em 0° a corrente está enrolada no cubo; o slider "Torre" vai de 0° a esse valor. Os elos sempre alcançam um pouco mais (número inteiro de elos), e essa sobra fica como folga nas duas pontas do giro | O espaço do canal (das pontas e do U) e no máximo 250 elos |
| **Tamanho interno** | Altura (no sentido do eixo da torre) × largura (de dentro para fora) | Largura de 6 a 150 mm (menos que 6 mm não cabe o pino); altura de um décimo a 4× a largura |
| **Separadores** | Nenhum, 1, 2 ou 3 chapas horizontais que dividem a altura em andares iguais, para os fios não se misturarem | Cada andar com pelo menos 3 mm de altura; o que não cabe fica bloqueado |
| **Espessura das paredes** | Das laterais e das chapas de cada elo | De 4% a 50% do tamanho interno (corrente grande pede parede grossa) |
| **Aperto do clique** | Suave, normal ou firme | Escolha com o teste do clique |
| **Parafuso** | M2 a M12 | A cabeça cabe no bloco da ponta; nem fino demais (≥ altura/16) nem grosso demais (≤ altura/3) para a corrente |
| **Tipo de cabeça** | Cilíndrica (allen, DIN 912) ou chata (escareada, DIN 7991) | — |
| **Quantos por ponta** | 1 ou 2 parafusos em cada ponta | Com 1, as pontas ficam mais curtas e a torre gira um pouco mais (e o cubo pode ser um pouco menor); 2 seguram melhor |

Os separadores têm 60% da espessura da parede (pelo menos 1 mm), vão de uma lateral à outra e
param antes dos pinos, para não atrapalhar a junta. Imprimem deitados junto com o elo, como as
laterais.

Os limites são calculados nessa ordem: tamanho interno → parede → separadores → parafuso →
diâmetro interno → raio → giro. Mudar uma medida de cima pode empurrar uma de baixo para o novo limite; o painel
mostra a faixa permitida de cada medida e avisa quando uma foi ajustada. Voltando a medida de
cima, a de baixo volta ao valor que você tinha escolhido.

Exemplo: cubo de 100 mm e corrente de 10 × 10 mm por dentro não aceitam raio de 10 mm; o mínimo
é 28 mm. Com menos, cada junta dobraria mais de 30°: a curva em U ficaria com poucos elos, toda
quebrada, e as laterais de fora abririam a ponto de mostrar os fios.

## Regras que o gerador segue

- **O passo dos elos é sempre o menor que o encaixe permite**, para a curva em U ter o maior
  número de elos possível. A inclinação da fenda (para imprimir sem suporte) não depende do
  batente: o elo entra dobrado até o batente e empurrado na direção da fenda.
- O número de elos é o menor que alcança o giro pedido.
- Cada junta tem **batentes nos dois sentidos**: as pontas das laterais são cortadas em planos
  que passam pelo pino, então no ângulo-limite as faces encostam inteiras. Um lado trava no
  ângulo da curva em U, o outro no ângulo do enrolamento no cubo, mais 4° de folga.
- O círculo dos pinos no cubo é afastado o bastante para o meio de cada elo reto não raspar no
  cubo.
- **Os elos não precisam de suporte.**
  - **Os elos imprimem deitados de lado.** As chapas ficam em pé e o pino sai na horizontal,
    curto. A fenda e o rasgo giram para cima; o fundo da língua é cortado a 45° onde passaria
    do chanfro do batente; onde o rasgo de baixo passa do ponto mais baixo, o fundo do braço
    segue reto, para não ficar pendurado.
  - **As pontas imprimem deitadas, como aparecem na prévia.** Precisam de suporte só embaixo
    do encaixe: na ponta fixa, sob a chapa de cima em volta da fenda; na ponta do cubo, sob a
    língua. Os furos dos parafusos, na horizontal, têm o teto em ponta para cima e saem sem
    suporte.
  - **Os testes fatiam essas peças** (pequena, padrão e grande) e falham se algo começar no ar.
- **Arredondado só onde ajuda**: nas pontas dos braços e nas quinas da boca do clique, nos
  degraus por onde os fios passam e nas bordas das janelas. Ficam vivos de propósito as faces
  dos batentes, os cantos onde a fenda encontra o furo (é o que segura o pino) e o furo do pino.
- **Os testes** sorteiam centenas de combinações (inclusive valores absurdos) e confirmam que
  tudo o que a tela deixa escolher monta, gira o que foi pedido, respeita os batentes, dobra no
  máximo 30° por junta e gira pelo menos meia volta; para
  várias medidas, de pequena a industrial, conferem que a corrente fecha em todo o giro, que
  nenhum elo encosta nas pontas, no cubo, na parede ou em outro elo, que as juntas só travam
  depois do ângulo calculado, que o pino só aperta a fenda ao entrar, que os furos dos
  parafusos passam e a cabeça cabe, e que cada peça sai como um sólido válido.

### Impressão e montagem

1. Imprima o **teste do clique** primeiro, em PETG (PLA serve, mas é mais quebradiço; nele
   prefira o aperto suave). Elos com camada de 0,12 a 0,16 mm (elos grandes aceitam mais), 3
   perímetros, sem suporte. Empurre o pino de um elo na boca de cada um dos três e escolha no
   site o aperto que deu um clique nítido sem forçar e girou solto depois. Ligue a compensação
   de "pé de elefante" do fatiador (0,1 a 0,15 mm) e deixe os suportes **desligados** nos elos.
   As pontas imprimem deitadas, como aparecem na prévia, com suporte só embaixo do encaixe.
2. Faça no seu cubo e na sua parede os furos dos parafusos (veja o conjunto montado) e as
   aberturas para os fios, em frente às janelas das pontas.
3. Passe os fios por dentro dos elos, como contas num colar, todos virados para o mesmo lado
   (com separadores, cada fio no seu andar).
4. Comece pela ponta fixa, **antes de parafusá-la**: a fenda dela é reta, então o primeiro elo
   entra reto, empurrado na direção da fenda. Depois, cada elo novo entra
   **dobrado para o lado que dobra mais**, até o batente, com o pino empurrado na direção da
   fenda. Termine encaixando a ponta do cubo no último elo.
5. Gire a torre até 0° (a corrente enrolada no cubo, como no conjunto montado) e parafuse as
   pontas por dentro do canal: a fixa na parede, a do cubo no cubo. Os fios saem pela janela da
   parede e entram pela janela do cubo.
6. Limite o giro da torre de 0° ao valor escolhido.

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

Depois abra `http://localhost:5173/`. Os testes ficam em `http://localhost:5173/tests/` (levam
uns 10 minutos: eles montam e fatiam peças de verdade); `tests/?only=parafusos` roda só os que
têm "parafusos" no nome.

## Publicar

Como é tudo estático, basta servir a pasta. No GitHub Pages: *Settings → Pages → Deploy from
a branch → main / root*.

## Estrutura

```
index.html, styles.css   página e estilo
assets/                  ícone, botão "Abrir" e as imagens deste README
src/main.js              estado, painéis, worker, animação do giro, downloads, idioma
src/ui.js                painéis gerados a partir das definições de campo, com os limites
src/i18n.js              todos os textos da página, em português e inglês
src/kit.js               parafusos a comprar, nomes dos arquivos e o LEIA-ME do ZIP
src/viewer.js            prévia 3D (three.js): a corrente no canal ou um elo sozinho
src/worker.js            geração fora da thread principal
src/zip.js               escrita do ZIP
src/core/config.js       campos da tela, parafusos e regras fixas
src/core/limits.js       a faixa de cada medida, em ordem, e os avisos quando algo é ajustado
src/core/sizing.js       tamanhos: seção do elo, encaixe, passo, assento dos parafusos, pontas, giro
src/core/design.js       raios, batentes, número de elos, faixa de giro, conferências
src/core/path.js         posição de cada elo para um ângulo da torre
src/geometry/            o elo, as pontas, a junta com o clique, ajudantes do OpenCascade e
                         a exportação STEP
tests/                   testes que rodam no navegador
tools/serve.ps1          servidor local para Windows
tools/estudo-encaixe/    estudo do clique com elementos finitos (Python)
```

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

- Guia opcional (fundo e parede) para quem não tem onde apoiar a corrente.
- Batente mecânico de várias voltas e suporte para o sensor de zero da torre.

## English

Browser-based generator of a 3D-printable **rotary cable carrier** (*turret chain*), from small
to industrial sizes. It carries cables from a fixed base to a turret that turns both ways
without twisting them. The page is in Portuguese and English (PT/EN switch at the top); the
README in the ZIP and the file names follow the language you pick.

- **What you set:** inner diameter (the hub, which turns with the turret), bend radius (of the
  U-turn, on the pin axes), how far the turret turns (from 0° up to that value; at 0° the chain
  is wrapped around the hub), inner size (height × width), 0 to 3 horizontal separators (levels
  of at least 3 mm), wall thickness, click tightness (soft, normal, firm), screw size (M2 to M12),
  head type (socket head or countersunk) and 1 or 2 screws per end.
- **What you get:** the link pitch, the number of links, the stop of each joint, the chain
  turning in 3D and **STEP files** (exact solids): the link (all the same, printed lying on its
  side), the fixed end (screwed to the wall), the hub end, a 3-link click test, all links side
  by side and the assembly for your CAD, plus the shopping list and assembly steps.
- **Links snap together** with a printed pin: no metal pins. Print the click test first and pick
  the tightness that clicked best on your printer.
- **The links need no supports** (they print lying on their side). The two ends print lying as
  in the preview, with support only under the joint; their screw holes have a pointed roof and
  need none. The tests slice the parts to make sure nothing starts in mid-air.
- **Every setting is limited by the others** (inner size → wall → separators → screw → inner
  diameter → bend radius → rotation), so a combination that cannot be built cannot be picked;
  a note says when a value was moved. The tests draw hundreds of combinations, including absurd
  ones, and check that everything the page allows builds, turns as far as asked and collides
  with nothing.
- Everything runs in your browser (OpenCascade compiled to WebAssembly through replicad, and
  three.js); nothing is sent to a server. Static site: run `python -m http.server 5173` in the
  folder (or double-click `abrir.cmd` on Windows) and open `http://localhost:5173/`.

## Licença

[Apache 2.0](LICENSE).
