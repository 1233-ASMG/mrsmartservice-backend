import { Body, Controller, Get, HttpException, HttpStatus, Param, Post, Req } from '@nestjs/common';
import { allowAttempt, clientKey } from '../../common/rate-limit.js';
import type { Request } from 'express';
import { ListReviewsUseCase } from './application/usecases/list-reviews.usecase.js';
import { CreateReviewUseCase } from './application/usecases/create-review.usecase.js';
import { CreateReviewDto } from './dto/create-review.dto.js';

function getClientIp(req: Request): string {
  // req.ip respeta "trust proxy" (main.ts); X-Forwarded-For crudo se puede falsificar.
  return clientKey(req);
}

@Controller('api/products/:id/reviews')
export class ReviewsController {
  constructor(
    private readonly listUC: ListReviewsUseCase,
    private readonly createUC: CreateReviewUseCase,
  ) {}

  @Get()
  list(@Param('id') id: string) {
    return this.listUC.execute(Number(id));
  }

  @Post()
  create(@Param('id') id: string, @Body() dto: CreateReviewDto, @Req() req: Request) {
    const clientIp = getClientIp(req);
    if (!allowAttempt(`review:${clientIp}`, 10, 60 * 60 * 1000)) {
      throw new HttpException({ error: 'too_many_attempts' }, HttpStatus.TOO_MANY_REQUESTS);
    }
    return this.createUC.execute(Number(id), dto, clientIp);
  }
}
