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
| `PORT` | `3001` | Porta HTTP |
| `FRONTEND_URL` | `http://localhost:3000` | Origens liberadas no CORS, separadas por vírgula |
| `DEEPSEEK_API_KEY` | (obrigatória) | Chave da API da DeepSeek |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | Endpoint da API |
| `DEEPSEEK_MODEL` | `deepseek-flash` | Modelo. `deepseek-v4-pro` dá mais qualidade e custa cerca de 4x mais |
| `MAX_UPLOAD_MB` | `10` | Tamanho máximo do arquivo, até 50 MB. Mantenha igual ao do front |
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
| `file` | Obrigatório. PDF, DOCX, DOC, TXT ou MD, até `MAX_UPLOAD_MB` |
| `questionCount` | De 5 a 20. Padrão: 10 |
| `difficulty` | `easy`, `medium`, `hard` ou `mixed`. Padrão: `mixed` |

```bash
curl -F file=@apostila.pdf -F questionCount=5 http://localhost:3001/api/quizzes
```

Resposta 200 (resumida):

```json
{
  "id": "3b9d6c1e-8f4a-4c2e-9a71-5d0e2f6b8c14",
  "title": "Simulado: Ciclo da Água",
  "sourceFileName": "apostila.pdf",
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
- `truncated: true` indica que o material passou de `MAX_INPUT_CHARS` e só o início foi usado.

Os erros seguem o formato do Nest, `{ "statusCode", "message", "error" }`, com `message` em pt-BR:

| Status | Quando |
| --- | --- |
| 400 | Arquivo ausente ou campos inválidos |
| 413 | Arquivo acima de `MAX_UPLOAD_MB` |
| 415 | Formato não suportado, pela extensão ou pelo conteúdo |
| 422 | Texto insuficiente (um PDF escaneado, por exemplo), arquivo corrompido ou protegido por senha |
| 502 | A IA falhou ou devolveu um formato inválido |
| 504 | A IA não respondeu a tempo |

## Observabilidade

O projeto já vem instrumentado com o [NestJS Observe](https://observe.nestjs.com) (`ObserveModule` em `src/app.module.ts`), mas só envia dados depois de conectado:

```bash
npx @nestjs/observe link
```

O comando grava `OBSERVE_APP_KEY` e `OBSERVE_APP_SECRET` no `.env`. Em produção, defina as duas no ambiente.

## Antes de publicar

Cada simulado gerado é uma chamada paga à DeepSeek. Antes de expor a API na internet:

- adicione rate limit com `@nestjs/throttler`;
- restrinja `FRONTEND_URL` ao domínio real.
