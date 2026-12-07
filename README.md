# SB Turismo — Painel de administração (site separado)

Painel de administração da **SB Turismo** (empresa Sandra Viagens), num site
**separado** do site do cliente. O cliente entra no site de viagens, faz o
cadastro e reserva — e nada disso aparece aqui. A dona entra só neste site,
com e-mail e senha, e vê as viagens, as reservas e os viajantes.

> **O que é isto:** um site estático só de administração, pronto para subir
> num repositório próprio no GitHub e publicar no GitHub Pages. Ele usa as
> **mesmas ações** do app do cliente (repositório `Sbviagens`,
> `functions/index.js`): `adminstatus`, `adminsetup`, `adminlogin`,
> `adminoverview`, `admincreatetrip`, `adminupdatetrip`, `admindeletetrip`,
> `admincanceltrip`, `admintrippassengers`, `adminsetpaymentstatus` e
> `logout`. Nenhum endpoint novo foi inventado.

## O que tem aqui

- **Tela de login primeiro** — nada do painel aparece sem entrar. No
  primeiro acesso a dona cria o e-mail e a senha do painel (`adminsetup`).
  Depois é só login (`adminlogin`).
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
  nas escritas, rodapé “Desenvolvido por DoMa TECH” com Instagram
  [@sandrabelli2026](https://www.instagram.com/sandrabelli2026/) e Facebook
  [Sandra Alexandre](https://www.facebook.com/sandra.alexandre.1422).
- No fim do painel ficam os botões pequenos **Ver site do cliente** e
  **Sair do painel**, lado a lado.

## Login de teste (temporário)

Só no modo local, nunca no Firebase: e-mail **Teste**, senha **123**
(também funciona como `teste@sbviagens.com` / `123`). É uma senha fraca,
só para testar.

⚠️ **Antes do uso real: crie o acesso próprio da dona e tire o login de
teste.** Para tirar, apague o bloco do login de teste em
`public/app.js` (função `adminLogin`, o `if` que aceita `Teste` / `123`) e
o botão laranja “Entrar com login de teste” das telas de primeiro acesso e
de login. Quem souber Teste / 123 entra no painel e vê nome, e-mail,
telefone e CPF dos viajantes.

## Como os dados chegam aqui — leia antes de publicar

O site do cliente e este painel precisam falar com o **mesmo banco**.
Existem dois modos:

| | Modo local (sem Firebase) | Modo Firebase (uso real) |
|---|---|---|
| Onde ficam os dados | No navegador, em `localStorage`, chave `sbviagens_db_v1` — a mesma do site do cliente | No Firestore, nas Cloud Functions — o mesmo banco do site do cliente |
| Os dois sites se enxergam? | **Não.** O `localStorage` é por site (por origem). Cada site do GitHub Pages tem o seu próprio banco. O painel mostra só o que foi criado/testado nele. | **Sim.** Os dois sites chamam as mesmas Cloud Functions e leem o mesmo Firestore. O cadastro do cliente cai no painel. |

Ou seja: **para os cadastros do cliente chegarem neste painel de verdade,
o Firebase precisa estar configurado nos dois sites.** Sem ele, este painel
serve só para testar (ele já vem com as 3 viagens de teste: Rio R$ 270,00,
Beto Carrero R$ 129,90 e Gramado R$ 189,90).

## Publicar no GitHub Pages (site separado)

1. Crie um **novo repositório** no GitHub (ex.: `Sbturismo-admin`), público.
2. Suba **todo o conteúdo desta pasta** (`public/`, `.github/`,
   `firebase.json`, `README.md`, `.gitignore`) para a branch `main`.
3. Em **Settings → Pages**, escolha **Source: GitHub Actions**. O workflow
   `.github/workflows/static.yml` já publica a pasta `public/`.
4. Abra o endereço do Pages (ex.:
   `https://DoMaTECH-dev.github.io/Sbturismo-admin/`). A primeira tela é o
   login do painel — não há nada do site do cliente aqui.
5. **Não coloque o link deste painel no site do cliente.** Guarde o endereço
   só com a dona.

## Ligar o Firebase (para os dados do cliente chegarem aqui)

1. No [console do Firebase](https://console.firebase.google.com/), crie o
   projeto (ou use o mesmo projeto do site do cliente — o ideal é o
   **mesmo projeto**).
2. Ative **Authentication** (e-mail/senha), **Firestore** e **Hosting**.
3. Publique as Cloud Functions do site do cliente (repositório `Sbviagens`,
   pasta `functions/`):
   ```bash
   cd Sbviagens
   npm install --prefix functions
   firebase deploy --only functions
   ```
   Elas já têm todas as ações que este painel usa.
4. No console do Firebase → Configurações do projeto → Seus apps, crie um
   app Web e copie a configuração.
5. Preencha `public/firebase-config.js` com a configuração do app Web e com
   a URL das Functions em `functionsBaseUrl`, ex.:
   `https://us-central1-sb-viagens.cloudfunctions.net/api`
6. Preencha a **mesma** `functionsBaseUrl` no `public/firebase-config.js`
   do site do cliente, se ainda não estiver.
7. Suba os arquivos de novo para o GitHub. Pronto: os dois sites passam a
   ler e escrever no mesmo Firestore.

## Testar no computador

```bash
cd public
python3 -m http.server 8000
```

Abra http://localhost:8000 — entra na tela de login do painel. Use o login
de teste (Teste / 123) ou crie o acesso da dona no primeiro acesso.

## Arquivos

- `public/index.html` — página do painel (mosaico, cabeçalho, rodapé)
- `public/styles.css` — visual (o mesmo do site do cliente)
- `public/app.js` — o painel todo (login, Resumo, Viagens, Viajantes,
  clientes da viagem, formulário com portfólio de fotos)
- `public/firebase-config.js` — configuração do Firebase (vazia = modo local)
- `public/images/` — 18 fotos do mosaico + capas das 3 viagens de teste
- `.github/workflows/static.yml` — publica a pasta `public/` no GitHub Pages
- `firebase.json` — configuração do Hosting (para `firebase deploy`)
