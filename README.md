# Bruceapp

App pessoal de treino, alimentação, hábitos e evolução. Web app instalável na tela inicial do
iPhone (PWA), hospedado no Netlify, com Supabase como banco a partir da Fase 2.

Uso pessoal de uma pessoa só. Sem feed, sem seguidores, sem ranking entre usuários.

## Estado atual

Todas as fases (0 a 6) implementadas: login por código, onboarding, hábitos, planos e sessão de
treino com recordes, diário alimentar com código de barras e estimativa por foto, evolução com
gráfico e fotos privadas, assistente Bruce AI, missões e pontos, lembretes por notificação, PIN,
exportação e exclusão de dados. Faltam passos de painel (chave da IA, modelo de e-mail) e a
validação no iPhone, listados em docs/ROADMAP.md.
O que está planejado, implementado e validado está em [docs/ROADMAP.md](docs/ROADMAP.md).

## Rodar localmente

Requer Node 22.12 ou superior.

```sh
npm install
npm run dev          # http://localhost:5173
```

## Comandos

| Comando             | O que faz                                                  |
| ------------------- | ---------------------------------------------------------- |
| `npm run dev`       | Servidor de desenvolvimento                                |
| `npm run build`     | Checagem de tipos + build de produção em `dist/`           |
| `npm run preview`   | Serve o build de produção                                  |
| `npm run lint`      | ESLint                                                     |
| `npm run typecheck` | TypeScript em modo strict                                  |
| `npm test`          | Testes unitários e de componente (Vitest)                  |
| `npm run test:e2e`  | Testes de ponta a ponta em viewport de iPhone (Playwright) |
| `npm run check`     | lint + tipos + testes + build, nesta ordem                 |

No ambiente de nuvem deste projeto, o Chromium já está instalado: rode os testes de ponta a ponta
com `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium npm run test:e2e`.

## Variáveis de ambiente

`.env.production` traz a URL e a chave publishable do Supabase e a chave pública VAPID das
notificações. São valores públicos por natureza
(vão para o navegador de qualquer forma; quem protege os dados é o RLS), então ficam versionados
para facilitar a hospedagem. Para desenvolvimento local, copie-o para `.env.local`.
Chaves secretas (service role do Supabase, provedor de IA, VAPID privada) ficam apenas como
segredos das Edge Functions, nunca no código do site.

## Publicação

Qualquer hospedagem de arquivos estáticos serve: rode `npm run build` e publique `dist/`, com
todas as rotas redirecionando para `index.html`. No Netlify, `netlify.toml` já faz isso e aplica os
cabeçalhos de segurança; em outra hospedagem, replique a CSP e os cabeçalhos desse arquivo. Para instalar no iPhone: abra o site no Safari, toque em Compartilhar e em
"Adicionar à Tela de Início". Lembretes por notificação só funcionam com o app instalado assim.

Na Vercel, `vercel.json` faz o mesmo papel do `netlify.toml`.

O site de autenticação de peças fica em `public/auth/` e abre em `/auth/`. É separado do app.

## Documentação

- [docs/PRODUCT_SPEC.md](docs/PRODUCT_SPEC.md) — o que o app faz e não faz
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — estrutura e decisões técnicas
- [docs/DESIGN.md](docs/DESIGN.md) — tokens, tipografia e regras visuais
- [docs/DATABASE.md](docs/DATABASE.md) — modelo de dados, pontos e funções
- [docs/SECURITY.md](docs/SECURITY.md) — segurança e privacidade
- [docs/TESTING.md](docs/TESTING.md) — o que é testado e como
- [docs/ROADMAP.md](docs/ROADMAP.md) — fases, estado e pendências
