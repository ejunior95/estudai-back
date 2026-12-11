import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { vi } from 'vitest';
import { YoutubeSearchService } from './youtube-search.service.js';

async function serviceWith(apiKey: string | undefined) {
  const moduleRef = await Test.createTestingModule({
    providers: [
      YoutubeSearchService,
      { provide: ConfigService, useValue: { get: () => apiKey } },
    ],
  }).compile();
  return moduleRef.get(YoutubeSearchService);
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const item = (videoId: unknown, title: unknown, channelTitle?: unknown) => ({
  id: { videoId },
  snippet: { title, channelTitle },
});

describe('YoutubeSearchService', () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch');

  // Corpo em bloco: uma função devolvida pelo hook vira limpeza no Vitest, e
  // o mock (que mockReset devolve) seria chamado depois de cada teste.
  beforeEach(() => {
    fetchMock.mockReset();
  });
  afterAll(() => {
    fetchMock.mockRestore();
  });

  it('sem chave, não chama o YouTube', async () => {
    const service = await serviceWith(undefined);

    await expect(service.search('fotossíntese')).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('busca em português, com SafeSearch e a chave no header', async () => {
    fetchMock.mockResolvedValue(json({ items: [] }));
    const service = await serviceWith('chave-secreta');

    await service.search('fotossíntese fase clara');

    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.origin + url.pathname).toBe(
      'https://www.googleapis.com/youtube/v3/search',
    );
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      q: 'fotossíntese fase clara',
      type: 'video',
      maxResults: '4',
      relevanceLanguage: 'pt',
      regionCode: 'BR',
      safeSearch: 'strict',
    });
    expect(url.toString()).not.toContain('chave-secreta');
    expect(init.headers).toMatchObject({ 'X-Goog-Api-Key': 'chave-secreta' });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('monta os vídeos, decodifica os títulos e ignora itens inválidos', async () => {
    fetchMock.mockResolvedValue(
      json({
        items: [
          item(
            'abcdefghijk',
            'Fotossíntese &quot;sem mistério&quot; &amp; mais',
            'Prof&#39;s Bio',
          ),
          item('curto', 'Id inválido'),
          item('lmnopqrstuv', ''),
          item('wxyz0123456', 'Sem canal'),
        ],
      }),
    );
    const service = await serviceWith('chave');

    await expect(service.search('fotossíntese')).resolves.toEqual([
      {
        id: 'abcdefghijk',
        title: 'Fotossíntese "sem mistério" & mais',
        channelTitle: "Prof's Bio",
        url: 'https://www.youtube.com/watch?v=abcdefghijk',
        thumbnailUrl: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg',
      },
      {
        id: 'wxyz0123456',
        title: 'Sem canal',
        channelTitle: '',
        url: 'https://www.youtube.com/watch?v=wxyz0123456',
        thumbnailUrl: 'https://i.ytimg.com/vi/wxyz0123456/hqdefault.jpg',
      },
    ]);
  });

  it('devolve [] quando a cota acaba', async () => {
    fetchMock.mockResolvedValue(
      json(
        { error: { code: 403, errors: [{ reason: 'quotaExceeded' }] } },
        403,
      ),
    );
    const service = await serviceWith('chave');

    await expect(service.search('fotossíntese')).resolves.toEqual([]);
  });

  it('devolve [] quando o YouTube não responde a tempo', async () => {
    fetchMock.mockRejectedValue(
      new DOMException('The operation timed out.', 'TimeoutError'),
    );
    const service = await serviceWith('chave');

    await expect(service.search('fotossíntese')).resolves.toEqual([]);
  });

  it('não busca com termos vazios', async () => {
    const service = await serviceWith('chave');

    await expect(service.search('   ')).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
