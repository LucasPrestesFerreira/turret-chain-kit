# Estudo do encaixe com clique

Pergunta: qual desenho de encaixe com pino impresso funciona melhor nos elos desta
corrente, impressos em FDM? O pino do elo de trás entra pela fenda da boca do elo da frente;
alguma parte precisa ceder para o pino passar e voltar ao lugar depois (o clique).

## Limites que vêm do resto do projeto

- **Elo fechado, um tipo só, encaixado empurrando um no outro.** As chapas da junta ficam
  em dois níveis (a boca por fora, a língua por dentro). Por isso o elo só imprime sem
  suporte **deitado de lado**: as chapas ficam em pé e o pino fica na horizontal.
- **A junta só pode ser montada no sentido da corrente.** De lado, a boca redonda de um elo
  bate nas paredes do outro. Então a fenda aponta para onde a corrente puxa: o que segura o
  elo é a própria mola do clique.
- **A boca é pequena.** Na corrente média, o raio da boca é 6 mm e o pino tem 3,2 mm de
  diâmetro. Dobrar a chapa para fora (como nas correntes porta-cabos comuns, que são bem
  maiores) daria 4 a 7 % de deformação no plástico: quebra. A mola tem que estar **no plano
  da chapa**.

## O que as referências dizem

- O snap-fit é dimensionado pela deformação máxima do plástico, não pela força. A deformação
  na raiz do braço é proporcional à espessura do braço vezes o quanto ele abre, dividido pelo
  comprimento ao quadrado ([Fictiv][fictiv], [Bayer/Covestro][bayer]).
- Para montar e desmontar várias vezes, use uns 60 % da deformação admissível de uma montagem
  só ([Bayer/Covestro][bayer]).
- Em FDM, a mola deve dobrar **ao longo das camadas**. Esforço atravessando as camadas aguenta
  mais ou menos a metade ([Hubs][hubs], [Hackaday][hackaday]).
- PLA é rígido e quebradiço (alongamento na ruptura ~8 %) e deforma com o tempo sob carga.
  PETG alonga ~24 % na ruptura e aguenta melhor encaixes repetidos ([Hackaday][hackaday]).
- Cada impressora erra diferente: folgas de 0,1 a 0,4 mm dependendo da máquina
  ([CCI Arts][cci]). Os modelos de corrente que funcionam bem mandam imprimir primeiro um
  teste com variações de folga ([MakerWorld][maker]).

## Como foi comparado

[`fea.py`](fea.py) faz uma análise de elementos finitos 2D (estado plano de tensão,
triângulos lineares) da chapa da boca. As paredes e o degrau de trás são presos; o pino é
uma abertura imposta na borda da fenda. A conta foi conferida com a fórmula de uma viga em
balanço: 0,090 N contra 0,090 N. [`estudo.py`](estudo.py) roda os desenhos e monta a tabela.
A deformação "entre camadas" é a parte que atravessa as camadas com o elo deitado de lado,
que é o ponto fraco da peça impressa.

```bash
pip install -r requirements.txt
python estudo.py            # small, medium e large
```

## Rodada 1: a fenda reta

Na primeira versão a fenda era reta, no sentido da corrente. PETG impresso (E = 2000 MPa);
as deformações não mudam com o material, e em PLA as forças são uns 75 % maiores.

| tamanho | desenho | aperto (mm) | força por braço (N) | deformação máx. (%) | entre camadas (%) |
|---|---|---|---|---|---|
| média | furo com fenda, sem alívio | 0,25 | 90 | 1,85 | 1,03 |
| média | garfo reto (dois braços retos ao longo do elo) | 0,40 | 7,4 | 2,90 | 2,42 |
| média | braço único, preso embaixo do furo | 0,25 | 3,5 | 1,20 | 1,10 |
| média | anel em C, braço 1,39 mm (1ª versão) | 0,25 | 4,5 | 1,14 | 0,80 |
| média | anel em C, braço 1,01 mm (2ª versão) | 0,35 | 3,2 | 1,32 | 0,72 |

- **O rasgo em arco que solta o anel é indispensável.** Sem ele a fenda pede uns 90 N por
  braço: o pino não entra ou quebra.
- **O anel em C ganhou dos outros desenhos.** No garfo reto, a ponta do rasgo do meio abre
  como uma rachadura e o esforço atravessa as camadas.
- **Braços finos com mais aperto** deixam o clique menos dependente da precisão da
  impressora, com a mesma deformação.

## Rodada 2: imprimir sem suporte

A rodada 1 olhou só a mecânica. Fatiei então as peças na posição de impressão. O fatiamento
foi exato, com o OpenCascade, em camadas de 0,2 mm, procurando o que começa no ar: as
"ilhas", material sem nada embaixo na camada anterior. É isso que faz o fatiador pedir
suporte, e suporte dentro do clique é impossível de tirar. O elo da rodada 1 tinha
**3 ilhas em cada chapa**, todas no clique:

1. a ponta do braço de cima, pendurada em cima da fenda;
2. a "orelha" da chapa em cima da entrada da fenda;
3. o fundo do anel, pendurado em cima do rasgo de baixo. Esta é a mais perigosa: a primeira
   camada cai no rasgo de 0,8 mm e pode soldar o braço na chapa, e aí o braço não abre mais.

### Primeira tentativa (descartada)

A primeira correção recortou a boca: tirou a chapa acima do braço de cima, deixou um lábio
em meia-lua embaixo, alargou o rasgo e afinou os braços para 0,75 a 1,0 mm. Ficou sem
ilhas, mas a boca virou um punhado de garras finas: frágil, cobrindo menos a junta e com uma
cara que não inspira confiança. Foi desfeita.

### A correção que ficou: girar a fenda e o rasgo, nada mais

A boca redonda continua inteira, com o mesmo anel em C de dois braços da 2ª versão. Só
mudam duas coisas:

- **A fenda e o rasgo em arco giram juntos para cima**, em volta do pino. Giram até o canto
  onde a fenda encontra o furo ficar no topo do furo, sempre dentro do batente da esquerda,
  que é o lado que dobra mais: uns 33° a 38°, conforme o tamanho. Com isso:
  - o lábio acima da fenda nasce do arco em cima do furo, em vez de começar no ar;
  - a raiz do anel fica do lado oposto à fenda, embaixo e atrás, e o fundo do braço de baixo
    passa a nascer da raiz (fica no máximo 0,06 mm abaixo dela).
- **Um cantinho da chapa, na frente da boca do rasgo, é cortado reto** na altura do topo do
  rasgo, uns 0,5 mm² por chapa. Ali a chapa formava um "vale" entre o rasgo e a fenda que
  começaria no ar; cortado, vira uma borda curta que sai da chapa de trás.

Resultado da auditoria (corrente média):

| peça | ilhas antes | ilhas agora |
|---|---|---|
| elo | 6 | **0** |
| ponta fixa | 0 | 0 |
| ponta do cubo | 0 | 0 |

A ponta fixa imprime em pé, sobre o bloco dos parafusos. A fenda dela fica quase na
vertical, então ela não precisou mudar.

Mecânica do mesmo clique, reto e girado:

| tamanho | fenda | aperto (mm) | força por braço (N) | deformação máx. (%) | entre camadas (%) |
|---|---|---|---|---|---|
| pequena | reta (2ª versão) | 0,29 | 2,8 | 1,17 | 0,61 |
| pequena | **girada 33°** | 0,29 | 3,5 | 1,24 | 0,93 |
| média | reta (2ª versão) | 0,35 | 3,3 | 1,23 | 0,66 |
| média | **girada 38°** | 0,35 | 3,7 | 1,23 | 0,97 |
| grande | reta (2ª versão) | 0,47 | 4,2 | 1,22 | 0,93 |
| grande | **girada 36°** | 0,47 | 4,9 | 1,36 | 1,08 |

- **Força e deformação máxima quase iguais.**
- **A deformação entre camadas sobe** de ~0,65 % para ~0,95 %: girado, o trecho do anel que
  mais dobra fica mais em pé na impressão.
- Em PETG isso tem folga; em PLA use o aperto "Suave".

Também testei, com a fenda inclinada, um braço só (imprime bem, mas segura uns 40 % menos e
força mais as camadas) e um braço reto ao longo do elo (curto demais dentro da boca:
deformaria 5 %).

Os testes do site (`tests/`) refazem a verificação de ilhas a cada mudança e conferem que
cada peça sai como um sólido válido.

## Arredondamentos no clique

- **Nas pontas dos dois braços**, onde o pino começa a empurrar: um raio no canto vivo, que
  o pino rasparia.
- **Nas pontas da chapa do outro lado do rasgo**, em frente às pontas dos braços.
- **Nas duas quinas de fora da entrada**, em cima e embaixo, e no fim do corte reto.
- **A fenda é estreita ao longo dos braços e só alarga a partir do meio do rasgo.** Uma
  dobra da parede colada na ponta do braço deixava um degrau de 0,04 mm, e nenhum
  arredondamento pegava ali.
- **As pontas do rasgo são redondas**, o que equivale a um raio na raiz de cada braço.
- **Ficam vivos os dois cantos onde a fenda encontra o furo.** São eles que seguram o pino:
  arredondar ali diminui a força para soltar.

Nas demais peças, o arredondamento nunca fica numa borda que vira "teto" na impressão. Ali
entra chanfro de 45°, como na borda de cima das janelas das pontas, que imprimem em pé.

## Como montar com a fenda inclinada

Dobre o elo novo para o lado da fenda, até o batente, e empurre o pino para dentro da boca do
elo anterior, na direção da fenda. O pino entra pela fenda e dá o clique; no caminho, só ele
encosta, mesmo quando a fenda é mais inclinada que o batente (os testes conferem esse caminho
com batentes de 6° a 30°). Depois a junta gira livre entre os
dois batentes. Na ponta fixa a fenda fica na vertical da impressão (a ponta imprime em pé),
girada para o lado da parede: o primeiro elo entra dobrado para esse lado, antes de a ponta
ser parafusada.

## Do pequeno ao industrial

O estudo foi feito com elos de 10 a 16 mm de largura. Para outros tamanhos, o gerador mantém
as proporções: o pino acompanha a largura interna (0,42 × o raio da língua), o braço tem 0,64 ×
o raio do pino, o rasgo 0,4 + 0,18 × o raio do pino (no mínimo 0,8 mm) e a interferência
continua sendo 16%, 22% ou 28% do raio do pino. Com tudo na mesma proporção, a deformação do
braço no clique é a mesma do estudo; a força cresce com o tamanho e com a espessura da chapa.
As folgas crescem devagar a partir de 30 mm de largura (dobram em 130 mm), porque peça grande
encolhe e empena mais. Em elos grandes o rasgo do braço de baixo termina antes dos 140°, onde o fundo do braço
desceria mais de 0,1 mm abaixo da raiz (pendurado na impressão); isso deixa esse braço um
pouco mais curto e firme.

## Limitações

- O modelo é 2D e linear: não tem atrito, contato real nem a anisotropia do FDM além da
  separação "ao longo / entre camadas". Serve para comparar desenhos, não para prever a força
  exata.
- A auditoria de ilhas não vê ponte nem queda de material: só diz se algo começa no ar. Os
  balanços que sobram (o fundo do braço de baixo sobre o rasgo, a parte de baixo da boca
  redonda e os pinos deitados) são curtos e não precisam de suporte.
- O teste do clique impresso é o que decide.

[fictiv]: https://www.fictiv.com/articles/how-to-design-snap-fit-components
[bayer]: https://fab.cba.mit.edu/classes/S62.12/people/vernelle.noel/Plastic_Snap_fit_design.pdf
[hubs]: https://www.hubs.com/knowledge-base/how-design-snap-fit-joints-3d-printing/
[hackaday]: https://hackaday.com/2022/11/11/oh-snap-3d-printing-snapping-parts-without-breakage
[cci]: https://wiki.cci.arts.ac.uk/books/digital-fabrication-lab/page/tolerances
[maker]: https://makerworld.com/en/models/2392293
