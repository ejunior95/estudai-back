# estudai-back

API do **EstudAI**. Gera simulados de múltipla escolha com a DeepSeek, a partir do material de estudo do aluno (PDF, DOCX, DOC, TXT ou MD) ou de um assunto digitado. Cada questão traz uma dica e até 3 termos-chave explicados, e o simulado vem com sugestões de vídeos do YouTube. A interface fica no repositório `estudai-front`.

NestJS 12 (ESM) · `@nestjs/ai` com `@ai-sdk/deepseek` · Zod · Vitest · oxlint

## Requisitos

- Node.js 22 ou mais recente
- Uma chave da API da DeepSeek: https://platform.deepseek.com
- Opcional: uma chave da YouTube Data API v3, para sugerir vídeos (veja "Deploy no Railway")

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
| `YOUTUBE_API_KEY` | (opcional) | Chave da YouTube Data API v3. Sem ela, o simulado sai sem vídeos (`videos: []`) |
| `RATE_LIMIT_PER_MINUTE` | `5` | Simulados por IP a cada minuto, somando as duas rotas de geração |
| `RATE_LIMIT_PER_DAY` | `100` | Simulados por IP a cada 24 h |

## Scripts

| Comando | Descrição |
| --- | --- |
| `npm run start:dev` | Sobe a API em modo watch, em http://localhost:3001 |
| `npm run start` | Sobe a API sem watch |
| `npm run build` | Compila para `dist/` |
| `npm run start:prod` | Roda a versão compilada |
| `npm test` | Roda os testes unitários |
| `npm run test:e2e` | Roda os testes e2e, com uma IA e um YouTube falsos (não chama a DeepSeek nem o YouTube) |
| `npm run test:cov` | Gera a cobertura de testes |
| `npm run lint` | Roda o oxlint, com checagem de tipos |
| `npm run format` | Roda o prettier em `src/` e `test/` |

## API

`GET /health` responde `{ "status": "ok" }`. Fica fora do prefixo `/api` e do rate limit.

### Simulado a partir de arquivos

`POST /api/quizzes` recebe `multipart/form-data`:

| Campo | Regra |
| --- | --- |
| `file` | Obrigatório. De 1 a 5 arquivos, um campo `file` por arquivo. PDF, DOCX, DOC, TXT ou MD, misturados ou não, somando até `MAX_UPLOAD_MB` |
| `questionCount` | De 5 a 20. Padrão: 10 |
| `difficulty` | `easy`, `medium`, `hard` ou `mixed`. Padrão: `mixed` |
| `previousQuestions` | Opcional. Uma lista JSON com até 60 enunciados já usados, cada um com até 300 caracteres. A IA cria questões diferentes deles |

```bash
curl -F file=@apostila.pdf -F file=@resumo.docx -F questionCount=5 http://localhost:3001/api/quizzes
```

### Simulado a partir de um assunto

`POST /api/quizzes/from-topic` recebe JSON:

| Campo | Regra |
| --- | --- |
| `topic` | Obrigatório. De 3 a 300 caracteres. Quebras de linha e espaços repetidos viram um espaço só |
| `questionCount` | De 5 a 20. Padrão: 10 |
| `difficulty` | `easy`, `medium`, `hard` ou `mixed`. Padrão: `mixed` |
| `previousQuestions` | Opcional. Uma lista com até 60 enunciados já usados, cada um com até 300 caracteres |

```bash
curl -H 'Content-Type: application/json' -d '{"topic":"Revolução Francesa","questionCount":5}' http://localhost:3001/api/quizzes/from-topic
```

Antes de gerar, a IA avalia se o texto serve como assunto de estudo. Se não servir, a API responde 422 sem gerar o simulado. A avaliação é uma chamada curta, que custa pouco.

### Resposta

As duas rotas respondem 200 no mesmo formato (resumido):

```json
{
  "id": "3b9d6c1e-8f4a-4c2e-9a71-5d0e2f6b8c14",
  "title": "Ciclo da Água",
  "topic": null,
  "sourceFileNames": ["apostila.pdf", "resumo.docx"],
  "sourceFileName": "apostila.pdf, resumo.docx",
  "createdAt": "2026-12-08T05:02:52.000Z",
  "difficulty": "mixed",
  "truncated": false,
  "videoSearchQuery": "ciclo da água evaporação condensação",
  "videos": [
    {
      "id": "abcdEFGH123",
      "title": "Ciclo da água: evaporação, condensação e precipitação",
      "channelTitle": "Canal de Exemplo",
      "url": "https://www.youtube.com/watch?v=abcdEFGH123",
      "thumbnailUrl": "https://i.ytimg.com/vi/abcdEFGH123/hqdefault.jpg"
    }
  ],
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
      "hint": "Pense no que aquece a água dos oceanos e dos rios.",
      "explanation": "A energia que move o ciclo da água vem do Sol, que aquece a água e provoca a evaporação.",
      "keyTerms": [
        {
          "term": "ciclo da água",
          "definition": "Circulação contínua da água entre oceanos, atmosfera e continentes, passando pelos estados líquido, sólido e gasoso."
        }
      ]
    }
  ]
}
```

- O servidor embaralha as alternativas: a resposta certa não fica sempre na mesma letra.
- `hint` é uma dica que orienta o raciocínio sem entregar a resposta.
- `keyTerms` traz de 0 a 3 termos do enunciado, cada um com a explicação, para o front destacá-los. O back só devolve um termo que:
  - aparece no `statement` exatamente como vem em `term`, como palavra inteira (o hífen conta como parte da palavra) e na grafia do enunciado;
  - não se sobrepõe a outro termo da mesma questão;
  - tem até 40 caracteres, com explicação de até 300;
  - tem uma explicação que não cita a alternativa correta.

  A lista vem na ordem do enunciado e vazia quando a IA não sugere termos ou erra o formato: o simulado nunca falha por causa dos termos. No simulado por arquivos, a explicação segue o material; se ele só usa o termo, vale uma definição consolidada de livro didático.
- `topic` traz o assunto digitado, ou `null` quando o simulado veio de arquivos. No simulado por assunto, `sourceFileNames` vem vazio, `sourceFileName` vem `""` e `truncated` vem `false`.
- `videos` traz de 0 a 4 vídeos do YouTube, buscados com `videoSearchQuery`. Sem `YOUTUBE_API_KEY`, com a cota esgotada ou com erro na busca, a lista vem vazia: o simulado nunca falha por causa dos vídeos.
- `sourceFileNames` traz os nomes na ordem do envio. `sourceFileName` está depreciado: são os mesmos nomes unidos por ", ", mantidos para abas com o front antigo.
- Com vários arquivos, a IA recebe cada texto depois de uma linha `=== Arquivo N de M: nome ===` e distribui as questões entre eles.
- `truncated: true` indica que o material passou de `MAX_INPUT_CHARS` e só o início dos arquivos mais longos foi usado. O limite é repartido entre os arquivos: um arquivo curto entra inteiro.

### Erros

Os erros seguem o formato do Nest, `{ "statusCode", "message", "error" }`, com `message` em pt-BR:

| Status | Quando |
| --- | --- |
| 400 | Nenhum arquivo, mais de 5 arquivos, arquivo fora do campo `file` ou campos inválidos, como um assunto fora de 3 a 300 caracteres ou um `previousQuestions` que não é uma lista JSON válida |
| 413 | Soma dos arquivos acima de `MAX_UPLOAD_MB` |
| 415 | Formato não suportado em algum arquivo, pela extensão ou pelo conteúdo |
| 422 | Algum arquivo com texto insuficiente (um PDF escaneado, por exemplo), corrompido ou protegido por senha. Na rota do assunto, um texto que a IA recusou como assunto de estudo |
| 429 | Limite de simulados por IP atingido (`RATE_LIMIT_PER_MINUTE` ou `RATE_LIMIT_PER_DAY`) |
| 502 | A IA falhou ou devolveu um formato inválido |
| 504 | A IA não respondeu a tempo |

- Os erros de 415 e 422 dos arquivos citam o nome do arquivo com problema.
- No 422 do assunto, a mensagem muda com o motivo: texto confuso, que não é um assunto de estudo, impróprio, ou que depende de um material específico. Neste último caso, ela sugere enviar o arquivo.
- No 429, o header `Retry-After-minute` ou `Retry-After-day` diz em quantos segundos tentar de novo.
- Nos erros de validação (400), `message` vem como lista, com o nome do campo antes de cada mensagem.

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

Para as sugestões de vídeos, crie a chave da YouTube Data API v3:

1. No Google Cloud Console, crie um projeto e ative a YouTube Data API v3.
2. Em "Credenciais", crie uma chave de API e restrinja a chave a essa API.
3. Ponha a chave em `YOUTUBE_API_KEY` no Railway.

A cota padrão da API dá cerca de 100 buscas por dia, e cada simulado gasta uma. Ela zera à meia-noite do horário do Pacífico. Sem a chave, ou com a cota esgotada, os simulados saem sem vídeos. As políticas dos YouTube API Services pedem uma política de privacidade no app: ela fica no front, em `/privacidade`.

Primeiro deploy, em ordem:

1. Publique a API e anote o domínio público.
2. Publique o front na Vercel com `NEXT_PUBLIC_API_URL=https://<dominio-da-api>/api`.
3. Ponha o domínio da Vercel em `FRONTEND_URL` no Railway.

A API não guarda estado, então um redeploy não perde dados.

## Segurança e custo

Cada simulado gerado é uma chamada paga à DeepSeek, e a API está na internet.

- **Rate limit.** Cada IP gera até `RATE_LIMIT_PER_MINUTE` simulados por minuto e `RATE_LIMIT_PER_DAY` por dia, somando as duas rotas. O CORS não substitui o rate limit: ele só barra navegadores, e `curl` ignora.
  - Os contadores ficam em memória, por instância: zeram a cada deploy, e cada instância conta separado.
  - Atrás do proxy do Railway, o IP do aluno vem do `X-Forwarded-For` (`trust proxy` igual a 1, em `src/app.setup.ts`). Com outro proxy na frente, como um CDN, ajuste o número de saltos.
  - Os alunos de uma escola costumam sair pelo mesmo IP: por isso o limite diário é folgado.
- **`FRONTEND_URL`** deve listar só o domínio real do front.
- **Logs.** O Railway guarda o stdout. A API registra só metadados, nunca o material, o assunto, as questões, os termos-chave, os termos de busca ou chaves.
