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

## Resultado

PETG impresso (E = 2000 MPa). As deformações não mudam com o material; em PLA as forças são
uns 75 % maiores.

| tamanho | desenho | aperto (mm) | força por braço (N) | deformação máx. (%) | entre camadas (%) |
|---|---|---|---|---|---|
| média | furo com fenda, sem alívio | 0,25 | 90 | 1,85 | 1,03 |
| média | garfo reto (dois braços retos ao longo do elo) | 0,40 | 7,4 | 3,50 | 3,29 |
| média | braço único, preso embaixo do furo | 0,25 | 3,5 | 1,20 | 1,10 |
| média | anel em C, braço 1,39 mm (versão anterior) | 0,25 | 4,5 | 1,14 | 0,80 |
| média | **anel em C, braço 1,01 mm (versão nova)** | **0,35** | **3,6** | **1,34** | **0,73** |
| pequena | anel em C, braço 1,16 mm (anterior) | 0,25 | 4,4 | 1,40 | 0,84 |
| pequena | **anel em C, braço 0,90 mm (nova)** | **0,29** | **3,4** | **1,40** | **0,76** |
| grande | anel em C, braço 1,80 mm (anterior) | 0,25 | 3,8 | 0,85 | 0,80 |
| grande | **anel em C, braço 1,36 mm (nova)** | **0,47** | **4,2** | **1,20** | **0,94** |

## Conclusões

1. **O rasgo em arco que solta o anel é indispensável.** Sem ele a fenda pede uns 90 N por
   braço: o pino não entra ou quebra.
2. **O anel em C é o melhor dos desenhos testados.** O garfo reto parecia melhor para as
   camadas, mas a ponta do rasgo do meio abre como uma rachadura, justamente atravessando as
   camadas (3,3 %). O braço único passa quase todo o esforço para entre as camadas.
3. **A mudança que vale a pena: braços mais finos e mais aperto.** Com a mesma deformação,
   o aperto passou de 0,25 para 0,29 a 0,47 mm, conforme o tamanho. Um erro de 0,1 mm da
   impressora agora muda a força em ~30 % em vez de ~40 %, e um erro para baixo não zera o
   clique.
4. **O ponto mais esforçado** fica na borda de trás do furo, onde o anel se prende. Com
   0,7 a 0,9 % entre camadas, o PETG tem folga. Em PLA é melhor usar o aperto "Suave".
5. **Depois do clique, nada fica forçado.** O pino gira com folga dentro do furo e os braços
   voltam ao lugar. Por isso o plástico não "cansa" com o tempo, como acontece num encaixe
   por pressão.

## O que mudou no gerador por causa disso

- Braços do anel mais finos (`armW`) e aperto em fração do pino, com três níveis: Suave,
  Normal e Firme.
- Download **"Teste do clique"**: 3 elos com 1, 2 e 3 pontos em cima (suave, normal, firme),
  para escolher o aperto antes de imprimir a corrente.
- Cone de reforço na raiz do pino, dentro da folga entre as chapas: tira o canto vivo onde o
  pino costuma quebrar.
- Orientação de impressão: elos com camada de 0,12 a 0,16 mm. Com o elo deitado, a largura da
  fenda fica na vertical e é arredondada para a altura da camada.

## Limitações

- O modelo é 2D e linear: não tem atrito, contato real nem a anisotropia do FDM além da
  separação "ao longo / entre camadas". Serve para comparar desenhos, não para prever a força
  exata. A força para encaixar e soltar depende do atrito e do ângulo de entrada; a estimativa
  grosseira é de 5 a 10 N para encaixar e de 10 a 25 N para soltar cada junta, em PETG.
- O teste do clique impresso é o que decide.

[fictiv]: https://www.fictiv.com/articles/how-to-design-snap-fit-components
[bayer]: https://fab.cba.mit.edu/classes/S62.12/people/vernelle.noel/Plastic_Snap_fit_design.pdf
[hubs]: https://www.hubs.com/knowledge-base/how-design-snap-fit-joints-3d-printing/
[hackaday]: https://hackaday.com/2022/11/11/oh-snap-3d-printing-snapping-parts-without-breakage
[cci]: https://wiki.cci.arts.ac.uk/books/digital-fabrication-lab/page/tolerances
[maker]: https://makerworld.com/en/models/2392293
