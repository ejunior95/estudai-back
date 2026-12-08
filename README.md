# estudai-back

API do **EstudAI**. Recebe o material de estudo do aluno (PDF, DOCX, DOC, TXT ou MD), extrai o texto e usa a DeepSeek para gerar um simulado de múltipla escolha. A interface fica no repositório `estudai-front`.

NestJS 12 (ESM) · `@nestjs/ai` com `@ai-sdk/deepseek` · Zod · Vitest · oxlint

## Requisitos

- Node.js 22 ou mais recente
- Uma chave da API da DeepSeek: https://platform.deepseek.com

## Configuração

```bash
npm install
cp -n .env.example .env   # -n: não sobrescreve um .env que já existe
```

Preencha o `.env`. Só `DEEPSEEK_API_KEY` é obrigatória: uma variável vazia ou ausente usa o padrão.

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `PORT` | `3001` | Porta HTTP. No Railway, quem define é a plataforma |
| `FRONTEND_URL` | `http://localhost:3000` | Origens liberadas no CORS, separadas por vírgula, sem barra final. Em produção, o domínio do front na Vercel |
| `DEEPSEEK_API_KEY` | (obrigatória) | Chave da API da DeepSeek |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | Endpoint da API |
| `DEEPSEEK_MODEL` | `deepseek-flash` | Modelo. `deepseek-v4-pro` dá mais qualidade e custa cerca de 4x mais |
| `MAX_UPLOAD_MB` | `10` | Tamanho máximo do envio, somando todos os arquivos, até 50 MB. Mantenha igual ao do front |
| `MAX_INPUT_CHARS` | `100000` | Máximo de caracteres enviados à IA; o excedente é cortado |

## Scripts

| Comando | Descrição |
| --- | --- |
| `npm run start:dev` | Sobe a API em modo watch, em http://localhost:3001 |
| `npm run start` | Sobe a API sem watch |
| `npm run build` | Compila para `dist/` |
| `npm run start:prod` | Roda a versão compilada |
| `npm test` | Roda os testes unitários |
| `npm run test:e2e` | Roda os testes e2e, com uma IA falsa (não chama a DeepSeek) |
| `npm run test:cov` | Gera a cobertura de testes |
| `npm run lint` | Roda o oxlint, com checagem de tipos |
| `npm run format` | Roda o prettier em `src/` e `test/` |

## API

`GET /health` responde `{ "status": "ok" }`.

`POST /api/quizzes` recebe `multipart/form-data`:

| Campo | Regra |
| --- | --- |
| `file` | Obrigatório. De 1 a 5 arquivos, um campo `file` por arquivo. PDF, DOCX, DOC, TXT ou MD, misturados ou não, somando até `MAX_UPLOAD_MB` |
| `questionCount` | De 5 a 20. Padrão: 10 |
| `difficulty` | `easy`, `medium`, `hard` ou `mixed`. Padrão: `mixed` |

```bash
curl -F file=@apostila.pdf -F file=@resumo.docx -F questionCount=5 http://localhost:3001/api/quizzes
```

Resposta 200 (resumida):

```json
{
  "id": "3b9d6c1e-8f4a-4c2e-9a71-5d0e2f6b8c14",
  "title": "Simulado: Ciclo da Água",
  "sourceFileNames": ["apostila.pdf", "resumo.docx"],
  "sourceFileName": "apostila.pdf, resumo.docx",
  "createdAt": "2026-12-08T05:02:52.000Z",
  "difficulty": "mixed",
  "truncated": false,
  "questions": [
    {
      "id": 1,
      "statement": "Qual é a principal fonte de energia que move o ciclo da água?",
      "options": [
        { "id": "A", "text": "A radiação solar" },
        { "id": "B", "text": "O calor interno da Terra" },
        { "id": "C", "text": "A gravidade terrestre" },
        { "id": "D", "text": "A energia dos ventos" }
      ],
      "correctOptionId": "A",
      "explanation": "A energia que move o ciclo da água vem do Sol, que aquece a água e provoca a evaporação."
    }
  ]
}
```

- O servidor embaralha as alternativas: a resposta certa não fica sempre na mesma letra.
- `sourceFileNames` traz os nomes na ordem do envio. `sourceFileName` está depreciado: são os mesmos nomes unidos por ", ", mantidos para abas com o front antigo.
- Com vários arquivos, a IA recebe cada texto depois de uma linha `=== Arquivo N de M: nome ===` e distribui as questões entre eles.
- `truncated: true` indica que o material passou de `MAX_INPUT_CHARS` e só o início dos arquivos mais longos foi usado. O limite é repartido entre os arquivos: um arquivo curto entra inteiro.

Os erros seguem o formato do Nest, `{ "statusCode", "message", "error" }`, com `message` em pt-BR:

| Status | Quando |
| --- | --- |
| 400 | Nenhum arquivo, mais de 5 arquivos, arquivo fora do campo `file` ou campos inválidos |
| 413 | Soma dos arquivos acima de `MAX_UPLOAD_MB` |
| 415 | Formato não suportado em algum arquivo, pela extensão ou pelo conteúdo |
| 422 | Algum arquivo com texto insuficiente (um PDF escaneado, por exemplo), corrompido ou protegido por senha |

Os erros de 415 e 422 citam o nome do arquivo com problema.
| 502 | A IA falhou ou devolveu um formato inválido |
| 504 | A IA não respondeu a tempo |

## Observabilidade

O projeto já vem instrumentado com o [NestJS Observe](https://observe.nestjs.com) (`ObserveModule` em `src/app.module.ts`), mas só envia dados depois de conectado:

```bash
npx @nestjs/observe link
```

O comando grava `OBSERVE_APP_KEY` e `OBSERVE_APP_SECRET` no `.env`. Em produção, defina as duas nas variáveis do serviço no Railway.

## Deploy no Railway

Em produção, a API roda no Railway. O front fica na Vercel e chama a API direto do navegador.

| Configuração | Valor |
| --- | --- |
| Build | `npm run build` |
| Start | `npm run start:prod` |
| Node | 22 ou mais recente. Fixe com `engines.node` no `package.json` ou com `RAILPACK_NODE_VERSION` |
| Healthcheck | `/health` |
| `PORT` | Injetada pelo Railway. Não defina |

Defina as variáveis da tabela de configuração no painel do serviço, junto com `NODE_ENV=production` e as do Observe. `FRONTEND_URL` recebe o domínio real do front na Vercel, sem barra final. Domínio de preview ou domínio extra entra na mesma lista, separado por vírgula.

Primeiro deploy, em ordem:

1. Publique a API e anote o domínio público.
2. Publique o front na Vercel com `NEXT_PUBLIC_API_URL=https://<dominio-da-api>/api`.
3. Ponha o domínio da Vercel em `FRONTEND_URL` no Railway.

A API não guarda estado, então um redeploy não perde dados.

## Segurança e custo

Cada simulado gerado é uma chamada paga à DeepSeek, e a API está na internet.

- **Rate limit pendente.** Adicione `@nestjs/throttler`, com `trust proxy` ligado, porque o Railway fica na frente do app. O CORS não substitui o rate limit: ele só barra navegadores, e `curl` ignora.
- **`FRONTEND_URL`** deve listar só o domínio real do front.
- **Logs.** O Railway guarda o stdout. A API registra só metadados, nunca o material, as questões ou chaves.
