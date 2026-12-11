import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { decodeHtmlEntities } from './decode-html-entities.js';

/** Um vídeo sugerido no fim do simulado. Faz parte da resposta da API. */
export interface Video {
  /** Id do vídeo no YouTube. */
  id: string;
  title: string;
  /** Nome do canal que publicou o vídeo. */
  channelTitle: string;
  url: string;
  /** 320×180 (16:9), servida pelo YouTube. */
  thumbnailUrl: string;
}

export const MAX_VIDEOS = 4;

const SEARCH_URL = 'https://www.googleapis.com/youtube/v3/search';
/** A busca é um extra: não pode segurar a resposta do simulado. */
const TIMEOUT_MS = 4_000;
/** Ids de vídeo do YouTube: 11 caracteres entre letras, números, `-` e `_`. */
const VIDEO_ID = /^[\w-]{11}$/;

interface SearchResponse {
  items?: {
    id?: { videoId?: unknown };
    snippet?: { title?: unknown; channelTitle?: unknown };
  }[];
}

interface ErrorResponse {
  error?: { errors?: { reason?: unknown }[] };
}

/**
 * Busca videoaulas no YouTube (YouTube Data API v3, `search.list`). Cada busca
 * gasta cota da chave: a padrão dá cerca de 100 por dia.
 */
@Injectable()
export class YoutubeSearchService {
  private readonly logger = new Logger(YoutubeSearchService.name);

  constructor(private readonly config: ConfigService<Env, true>) {}

  /**
   * Até `MAX_VIDEOS` vídeos para os termos, em português e com SafeSearch
   * estrito. Nunca falha: sem chave, com erro, sem cota ou depois de
   * `TIMEOUT_MS`, devolve `[]`, e o simulado sai sem vídeos.
   */
  async search(query: string): Promise<Video[]> {
    const apiKey = this.config.get('YOUTUBE_API_KEY', { infer: true });
    if (!apiKey || !query.trim()) return [];

    const url = new URL(SEARCH_URL);
    url.search = new URLSearchParams({
      part: 'snippet',
      type: 'video',
      maxResults: String(MAX_VIDEOS),
      q: query,
      relevanceLanguage: 'pt',
      regionCode: 'BR',
      safeSearch: 'strict',
      // De 4 a 20 minutos: sem Shorts e sem aulas de horas.
      videoDuration: 'medium',
      fields: 'items(id/videoId,snippet(title,channelTitle))',
    }).toString();

    const startedAt = performance.now();
    const elapsed = () => Math.round(performance.now() - startedAt);
    try {
      const response = await fetch(url, {
        // A chave vai no header, e não na URL, que aparece em traces e logs.
        headers: { 'X-Goog-Api-Key': apiKey, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) {
        this.logger.warn('A busca de vídeos falhou', {
          status: response.status,
          reason: await errorReason(response),
          ms: elapsed(),
        });
        return [];
      }
      const videos = toVideos((await response.json()) as SearchResponse);
      // Os termos de busca vêm do material: não vão para o log.
      this.logger.log('Vídeos sugeridos', {
        videos: videos.length,
        ms: elapsed(),
      });
      return videos;
    } catch (error) {
      this.logger.warn('A busca de vídeos falhou', {
        error: error instanceof Error ? error.name : 'unknown',
        ms: elapsed(),
      });
      return [];
    }
  }
}

function toVideos(body: SearchResponse): Video[] {
  const videos: Video[] = [];
  for (const item of body.items ?? []) {
    const id = item.id?.videoId;
    const title = item.snippet?.title;
    const channelTitle = item.snippet?.channelTitle;
    if (typeof id !== 'string' || !VIDEO_ID.test(id)) continue;
    if (typeof title !== 'string' || !title.trim()) continue;
    videos.push({
      id,
      title: decodeHtmlEntities(title).trim(),
      channelTitle:
        typeof channelTitle === 'string'
          ? decodeHtmlEntities(channelTitle).trim()
          : '',
      url: `https://www.youtube.com/watch?v=${id}`,
      // 480×360, existe em todo vídeo. Em 4:3, com faixas pretas nos vídeos
      // 16:9, que o front corta (`object-cover`). A de 320 px borra em retina.
      thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    });
  }
  return videos.slice(0, MAX_VIDEOS);
}

/** O motivo do erro do Google (`quotaExceeded`, `keyInvalid`...), sem a mensagem. */
async function errorReason(response: Response): Promise<string | undefined> {
  try {
    const body = (await response.json()) as ErrorResponse;
    const reason = body.error?.errors?.[0]?.reason;
    return typeof reason === 'string' ? reason : undefined;
  } catch {
    return undefined;
  }
}
