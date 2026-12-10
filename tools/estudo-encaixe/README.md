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

As regras para nada começar no ar, com o elo deitado de lado:

- **A fenda sobe inclinada.** Ela pode apontar até o batente da esquerda, que é o lado que
  dobra mais. Inclinada uns 33° a 49° (conforme o tamanho), o teto da fenda começa no topo do
  furo, que é um arco, e sobe em rampa.
- **O anel se prende do lado oposto à fenda.** Assim cada braço nasce da raiz e sobe.
- **Nada de chapa sobrando em cima do braço de cima**, na frente do batente.
- **O rasgo de baixo é mais largo (1,2 mm)**, para as primeiras camadas do braço de baixo
  não alcançarem a chapa.
- **A língua do pino é cortada a 45° embaixo**, onde ficaria pendurada.
- **A boca redonda é cortada a 45°** onde encostaria na mesa.

Desenhos testados nesta rodada:

| tamanho | desenho | aperto (mm) | força por braço (N) | deformação máx. (%) | entre camadas (%) |
|---|---|---|---|---|---|
| média | fenda inclinada, braço único | 0,35 | 2,8 | 1,37 | 1,10 |
| média | fenda inclinada, braço reto ao longo do elo | 0,35 | 22 | 4,97 | 3,60 |
| média | **fenda inclinada, dois braços de 0,80 mm (versão atual)** | **0,30** | **5,1** | **1,19** | **0,97** |
| pequena | **idem, braços de 0,75 mm** | **0,25** | **3,4** | **1,26** | **1,04** |
| grande | **idem, braços de 1,00 mm** | **0,40** | **8,5** | **1,20** | **0,97** |

- O braço único imprime bem, mas segura uns 40 % menos e força mais as camadas.
- O braço reto é curto demais dentro da boca redonda: deformaria 5 % e quebraria.
- Com os **dois braços**, a força do clique é igual ou maior que a da 2ª versão, com
  deformação máxima menor. O preço é a deformação entre camadas, que sobe de 0,7 para cerca
  de 1 %, porque o braço de cima dobra mais na vertical. Em PETG isso tem folga; em PLA use o
  aperto "Suave".

Resultado da auditoria de impressão (corrente média):

| peça | ilhas antes | ilhas agora |
|---|---|---|
| elo | 6 | **0** |
| ponta fixa | 0 | 0 |
| ponta do cubo | 0 | 0 |

A ponta fixa imprime em pé, sobre o bloco dos parafusos, e por isso já saía sem ilhas: a
fenda reta dela ficava quase na vertical. O clique novo dela segue a mesma ideia: a fenda
aponta o mais perto possível do "para cima" dela, uns 14° para o lado do batente menor. Usar
nela a fenda inclinada do elo criaria 4 ilhas.

Os testes do site (`tests/`) refazem essa verificação de ilhas a cada mudança e conferem que
cada peça sai como um sólido válido.

## Arredondamentos no clique

- **Na ponta do braço de cima**, que é onde o pino começa a empurrar: um raio no canto
  vivo, que o pino rasparia.
- **Na quina da frente do lábio de baixo.**
- **A entrada da fenda se alarga depois dos braços.** O pino entra guiado e só aperta entre os
  dois braços.
- **As pontas dos rasgos são redondas**, o que equivale a um raio na raiz de cada braço.
- **Ficam vivos os dois cantos onde a fenda encontra o furo.** São eles que seguram o pino:
  arredondar ali diminui a força para soltar.

Nas demais peças, o arredondamento nunca fica numa borda que vira "teto" na impressão. Ali
entra chanfro de 45°, como na borda de cima das janelas das pontas, que imprimem em pé.

## Como montar com a fenda inclinada

Dobre o elo novo para o lado que dobra mais (o batente maior), quase até encostar, e empurre
o pino para dentro da boca do elo anterior. O pino entra no sentido da fenda e dá o clique.
Depois a junta gira livre entre os dois batentes.

Na corrente reta, puxada, o pino é puxado uns 35° fora do eixo da fenda e encosta no canto
de baixo dela, não no meio da passagem. Pela geometria isso tende a segurar mais do que a
fenda reta da 1ª versão, mas essa força não foi calculada.

## Limitações

- O modelo é 2D e linear: não tem atrito, contato real nem a anisotropia do FDM além da
  separação "ao longo / entre camadas". Serve para comparar desenhos, não para prever a força
  exata.
- A auditoria de ilhas não vê ponte nem queda de material: só diz se algo começa no ar. Os
  balanços que sobram (embaixo do braço de baixo, sobre o rasgo largo, e nos pinos deitados)
  são curtos e não precisam de suporte.
- O teste do clique impresso é o que decide.

[fictiv]: https://www.fictiv.com/articles/how-to-design-snap-fit-components
[bayer]: https://fab.cba.mit.edu/classes/S62.12/people/vernelle.noel/Plastic_Snap_fit_design.pdf
[hubs]: https://www.hubs.com/knowledge-base/how-design-snap-fit-joints-3d-printing/
[hackaday]: https://hackaday.com/2022/11/11/oh-snap-3d-printing-snapping-parts-without-breakage
[cci]: https://wiki.cci.arts.ac.uk/books/digital-fabrication-lab/page/tolerances
[maker]: https://makerworld.com/en/models/2392293
