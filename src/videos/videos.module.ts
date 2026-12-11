import { Module } from '@nestjs/common';
import { YoutubeSearchService } from './youtube-search.service.js';

@Module({
  providers: [YoutubeSearchService],
  exports: [YoutubeSearchService],
})
export class VideosModule {}
