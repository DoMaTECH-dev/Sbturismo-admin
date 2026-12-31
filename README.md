# SB Turismo — Painel de administração (site separado)

Painel de administração da **SB Turismo** (empresa Sandra Viagens), num site
**separado** do site do cliente. O cliente entra no site de viagens, faz o
cadastro e reserva — e nada disso aparece aqui. A dona entra só neste site,
com e-mail e senha, e vê as viagens, as reservas e os viajantes.

> **Firebase direto, sem Cloud Functions:** este painel fala direto com o
> Firebase pelo SDK Web (Authentication + Firestore + Storage). Não há
> servidor, não há plano Blaze e não há `functionsBaseUrl`. O projeto é o
> **sb-turismo** (plano Spark).

## O que tem aqui

- **Tela de login primeiro** — nada do painel aparece sem entrar. O login é
  a conta da dona no Firebase Authentication: e-mail
  **sbturismo.bus@gmail.com**. Só esse e-mail tem acesso ao painel —
  qualquer outro usuário logado é recusado. Nenhuma senha está no código.
- **Resumo** — Viagens ativas, Reservas confirmadas, Pessoas confirmadas,
  Viajantes cadastrados (cartões clicáveis, abrem a lista de cada um) e
  Receita num retângulo largo embaixo, com o valor grande.
- **Viagens** — lista as viagens, criar / editar / excluir / cancelar.
  Cada viagem tem destino, data, horário, duração, preço, classe do ônibus,
  assentos, mínimo de pessoas, descrição e observações, e um **portfólio de
  até 10 fotos** (upload JPG/PNG/WebP até 6 MB cada, ou por link — a
  primeira foto é a capa). Todas as viagens saem de Santa Cecília (SC).
- **Viajantes** — tabela com nome, e-mail, telefone e CPF.
- **Clientes da viagem** — clicando numa viagem, abre a tela só dela com
  nome, telefone, e-mail, assento, código da reserva, valor, **Pago /
  Pendente** (dá para trocar) e o botão **Chamar no WhatsApp**, que usa o
  telefone cadastrado (com DDI 55).
- **Visual igual ao site do cliente** — SB Turismo, tema claro, mosaico de
  fotos de turismo no fundo do site todo, cabeçalho branco sólido, botões
  fortes em verde-escuro/laranja com texto branco sólido e **sem brilho**
  nas escritas, rodapé “Desenvolvido por MaDo-Tech” com Instagram
  [@sandrabelli2026](https://www.instagram.com/sandrabelli2026/) e Facebook
  [Sandra Alexandre](https://www.facebook.com/sandra.alexandre.1422).
- No fim do painel ficam os botões pequenos **Ver site do cliente** e
  **Sair do painel**, lado a lado.

## Login de teste — removido

O login de teste do painel foi removido do código (não há mais login de
teste em nenhum modo). No modo local, crie o acesso da dona no primeiro
acesso; no modo Firebase o login é sempre o Firebase Auth e só o e-mail
da dona é aceito.

## Como os dados chegam aqui — leia antes de publicar

O site do cliente e este painel precisam falar com o **mesmo banco**
(Firestore, projeto **sb-turismo**). Existem dois modos:

| | Modo local (sem Firebase) | Modo Firebase (uso real) |
|---|---|---|
| Onde ficam os dados | No navegador, em `localStorage`, chave `sbviagens_db_v1` — a mesma do site do cliente | No Firestore, coleções `trips`, `bookings` e `travelers` — as mesmas do site do cliente |
| Os dois sites se enxergam? | **Não.** O `localStorage` é por site (por origem). Cada site do GitHub Pages tem o seu próprio banco. O painel mostra só o que foi criado/testado nele. | **Sim.** Os dois sites leem e escrevem direto no mesmo Firestore, pelo SDK Web. O cadastro do cliente cai no painel. |
| Login | Acesso criado no primeiro acesso | Só **sbturismo.bus@gmail.com** (Firebase Auth) |
| Viagens de teste | O painel semeia as 3 viagens de teste (Rio R$ 270,00, Beto Carrero R$ 129,90 e Gramado R$ 189,90) | O painel **não** semeia nada — se `trips` estiver vazia, mostra “nenhuma viagem”. É o site do cliente que semeia as 3 viagens de teste quando a coleção está vazia. |

Ou seja: **para os cadastros do cliente chegarem neste painel de verdade,
o Firebase precisa estar configurado nos dois sites.** Sem ele, este painel
serve só para testar.

## As 3 coleções (iguais às do site do cliente)

| Coleção | Documento | Quem escreve |
|---|---|---|
| `trips` | Uma viagem: `id` (ex.: `santa-cecilia-rio-de-janeiro\|2026-12-18\|00:58`), `origin` = `"Santa Cecília"`, `originState` = `"SC"`, `destination`, `destinationState`, `date`, `departTime`, `arriveTime` (recalculado de saída + duração), `arriveNextDay`, `durationMinutes`, `priceCents` (+ `price` em reais), `busClass`, `totalSeats`, `minPeople`, `description`, `amenities`, `photos[]`, `imageUrl` (a 1ª foto = capa), `cancelled`, `createdAt` | Só a dona (painel) |
| `bookings` | Uma reserva: `id`, `code`, `tripId`, `accountId` (uid do Auth do viajante), `seat`, `paymentMethod`, `paymentStatus` (`"pago"` / `"pendente"`), `traveler` `{name, cpf, email, phone, birthDate}`, `amountCents`, `cancelled`, `createdAt` | O viajante cria a própria; só a dona altera (ex.: Pago/Pendente) |
| `travelers` | Um viajante: documento com id = uid do Auth, `name`, `email`, `phone`, `cpf`, `birthDate` | O próprio viajante (e a dona lê) |

## Publicar no GitHub Pages (site separado)

1. Crie um **novo repositório** no GitHub (ex.: `Sbturismo-admin`), público.
2. Suba **todo o conteúdo desta pasta** (`public/`, `.github/`,
   `firebase.json`, `firestore.rules`, `storage.rules`, `README.md`,
   `.gitignore`) para a branch `main`.
3. Em **Settings → Pages**, escolha **Source: GitHub Actions**. O workflow
   `.github/workflows/static.yml` já publica a pasta `public/`.
4. Abra o endereço do Pages (ex.:
   `https://DoMaTECH-dev.github.io/Sbturismo-admin/`). A primeira tela é o
   login do painel — não há nada do site do cliente aqui.
5. **Não coloque o link deste painel no site do cliente.** Guarde o endereço
   só com a dona.

## Ligar o Firebase (para os dados do cliente chegarem aqui)

O projeto **sb-turismo** já existe (plano Spark), com Authentication
(e-mail/senha) ativado, Firestore criado (southamerica-east1, modo de
produção), app Web registrado e a conta da dona
**sbturismo.bus@gmail.com** criada no Authentication. Falta só publicar
as regras — sem elas o painel não consegue ler nem escrever no banco.

1. No [console do Firebase](https://console.firebase.google.com/), abra o
   projeto **sb-turismo**.
2. **Firestore → Regras:** cole o conteúdo de `firestore.rules` desta
   pasta e publique. (Ou, com o Firebase CLI: `firebase deploy --only
   firestore:rules`.)
3. **Storage → Regras:** cole o conteúdo de `storage.rules` desta pasta e
   publique. (Ou: `firebase deploy --only storage`.)
4. **Authentication:** confirme que existe o usuário
   **sbturismo.bus@gmail.com** (provedor e-mail/senha). A senha dela só
   existe no Firebase — nunca está no código.
5. A configuração do app Web já está em `public/firebase-config.js`
   (`apiKey`, `authDomain`, `projectId`, `storageBucket`,
   `messagingSenderId`, `appId`). Enquanto ela estiver vazia, o painel roda
   em modo local.
6. Suba os arquivos de novo para o GitHub. Pronto: o painel passa a ler e
   escrever no mesmo Firestore do site do cliente.

### As regras (resumo — o texto completo está nos arquivos)

- `trips`: leitura pública (o catálogo aparece no site do cliente);
  escrita **só** com `request.auth.token.email ==
  "sbturismo.bus@gmail.com"`.
- `bookings`: a dona lê e altera tudo; o viajante logado só lê as próprias
  reservas (`accountId == uid`) e só cria reserva para a própria conta.
- `travelers`: cada viajante só lê/escreve o próprio documento (id = uid);
  a dona lê todos.
- `admin/*`: ninguém lê nem escreve direto (legado da época das Functions).
- Storage `trip-photos/<id-da-viagem>/*`: leitura pública; upload só da
  dona, só JPG/PNG/WebP até 6 MB.

⚠️ **As regras antigas do projeto não servem mais:** elas foram escritas
para o backend de Cloud Functions (escrita direta bloqueada, e o Storage
exigia um campo `role == "admin"` no usuário, campo que não existe). Os
arquivos `firestore.rules` e `storage.rules` desta pasta são as regras
novas, já ajustadas para o acesso direto — é preciso publicar **estas**.

## Fotos das viagens (Storage)

- Ao salvar a viagem no modo Firebase, cada foto enviada por upload é
  compactada no navegador (máx. 1200px, JPEG 0,8) e enviada ao Firebase
  Storage, na pasta `trip-photos/<id-da-viagem>/`. A URL de download vai
  para o `photos[]` da viagem (a 1ª é a capa, em `imageUrl`).
- Fotos adicionadas por link (URL) são guardadas como estão, sem upload.
- **Se o envio ao Storage falhar** (ex.: regras do Storage ainda não
  publicadas, ou sem internet): a foto só fica guardada como data URL
  dentro do documento da viagem quando for pequena (até ~300 KB por foto,
  ~600 KB no total); foto grande demais é descartada. Nos dois casos o
  painel mostra o aviso na tela depois de salvar, com o motivo do erro.
  Publique as regras do Storage para o upload funcionar.
- No modo local as fotos ficam guardadas no documento, no localStorage,
  como antes.

## Testar no computador

```bash
cd public
python3 -m http.server 8000
```

Abra http://localhost:8000 — entra na tela de login do painel. Com a
configuração do Firebase preenchida, entra com **sbturismo.bus@gmail.com**
e a senha criada no Authentication; sem a configuração (modo local), cria
o acesso da dona no primeiro acesso.

## Arquivos

- `public/index.html` — página do painel (mosaico, cabeçalho, rodapé) + SDK do Firebase (compat 10.12.2)
- `public/styles.css` — visual (o mesmo do site do cliente)
- `public/app.js` — o painel todo (login, Resumo, Viagens, Viajantes,
  clientes da viagem, formulário com portfólio de fotos; modos local e
  Firebase)
- `public/firebase-config.js` — configuração do Firebase (vazia = modo local)
- `public/images/` — 18 fotos do mosaico + capas das 3 viagens de teste
- `firestore.rules` — regras do Firestore para o acesso direto (sem Functions)
- `storage.rules` — regras do Storage para as fotos das viagens
- `.github/workflows/static.yml` — publica a pasta `public/` no GitHub Pages
- `firebase.json` — configuração do Hosting + regras (para `firebase deploy`)


<!-- MaDo-Tech -->
