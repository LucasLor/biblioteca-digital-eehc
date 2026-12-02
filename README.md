# biblioteca-digital-eehc

Projeto de ensino: uma biblioteca digital com API feita em Node.js.

## Como iniciar a API

Você precisa ter o Node.js 22 LTS instalado. O `better-sqlite3` usado pelo projeto não possui versão pré-compilada compatível com o Node.js 24 no ambiente atual.

1. Entre na pasta do backend:

   ```
   cd backend
   ```

2. Instale as dependências (só na primeira vez):

   ```
   npm install
   ```

3. Inicie a API:

   ```
   npm start
   ```

4. Teste abrindo no navegador: http://localhost:3000

   Se aparecer a mensagem "API da Biblioteca Digital EEHC funcionando!", deu certo.

Para parar a API, aperte `Ctrl + C` no terminal.

### Dados iniciais (seed)

O banco começa vazio. Para cadastrar os gêneros e coleções de exemplo, rode na pasta `backend` (só em desenvolvimento):

```
npm run db:seed
```

Pode rodar mais de uma vez: nada é duplicado.

Dica: com `npm run dev` a API reinicia sozinha toda vez que você salvar um arquivo.

## Acesso administrativo

O painel administrativo fica em http://localhost:3000/biblioteca-adm/ e exige uma conta de administrador.

Para criar uma conta pela API (rota aberta, ainda não há tela de cadastro):

```
POST /auth/register
Content-Type: application/json

{ "email": "voce@exemplo.com", "password": "minimo-5-caracteres" }
```

Respostas: `201` conta criada, `400` dados inválidos, `409` e-mail já cadastrado. Depois é só entrar pela tela de login. Também é possível criar ou trocar a senha de uma conta pelo terminal:

1. Na pasta `backend`, instale as dependências e crie a conta:

   ```
   npm install
   npm run admin:setup
   ```

   O assistente pede o e-mail e uma senha de 5 a 128 caracteres (asteriscos aparecem enquanto você digita). Para trocar a senha de uma conta, execute o mesmo comando com o mesmo e-mail.

2. Para habilitar a recuperação de senha, copie `backend/.env.example` para `backend/.env` e preencha as configurações SMTP com os dados do provedor de e-mail. Em produção, ajuste também `APP_BASE_URL` para o endereço HTTPS público do sistema e `NODE_ENV=production` para ativar o cookie seguro. Não compartilhe nem versione o arquivo `.env`.

3. Inicie o servidor com `npm start`. As páginas e operações de escrita do painel exigem uma sessão administrativa; o catálogo e o envio público de sugestões continuam disponíveis sem login.

## Produção (VM + Docker + Cloudflare Tunnel)

O sistema roda em https://biblioteca.eehc.com.br com `docker compose` (app + túnel da Cloudflare). O banco continua sendo SQLite, salvo na máquina em `data/biblioteca.db`. O seed não é usado em produção.

1. Crie um arquivo `.env` na raiz do projeto com o token do túnel: `TUNNEL_TOKEN=...`
2. Suba: `docker compose up -d --build`
3. Crie a conta de administrador: `docker compose exec biblioteca npm run admin:setup`

Para atualizar depois de um `git pull`, rode `docker compose up -d --build` de novo. Faça backup copiando o arquivo `data/biblioteca.db`.
