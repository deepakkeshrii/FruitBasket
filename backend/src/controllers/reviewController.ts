import type { Request, Response } from 'express';
import { z } from 'zod';
import { parse } from '../middleware/validate.js';
import { reviewService } from '../services/reviewService.js';
import { idParam } from '../validators/common.js';
import { adminReviewQuery, moderateSchema, publicReviewQuery, replySchema, reviewSchema } from '../validators/reviewValidators.js';

const productKey = z.object({ idOrSlug: z.string().trim().min(1).max(170).regex(/^[a-z0-9-]+$/i) });

export const reviewController = {
  async listPublic(req: Request, res: Response) {
    const { idOrSlug } = parse(productKey, req.params);
    res.json(await reviewService.listPublic(idOrSlug, parse(publicReviewQuery, req.query), req.auth));
  },

  async mine(req: Request, res: Response) {
    const { idOrSlug } = parse(productKey, req.params);
    res.json({ data: await reviewService.mine(idOrSlug, req.auth!) });
  },

  async create(req: Request, res: Response) {
    const { idOrSlug } = parse(productKey, req.params);
    res.status(201).json({ data: await reviewService.create(req.auth!, idOrSlug, parse(reviewSchema, req.body), req) });
  },

  async update(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    res.json({ data: await reviewService.update(req.auth!, id, parse(reviewSchema, req.body), req) });
  },

  async remove(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    await reviewService.remove(req.auth!, id, req);
    res.status(204).end();
  },

  async listMine(req: Request, res: Response) {
    res.json({ data: await reviewService.listMine(req.auth!) });
  },

  async reviewableForOrder(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    res.json({ data: await reviewService.reviewableForOrder(req.auth!, id) });
  },

  async adminList(req: Request, res: Response) {
    res.json(await reviewService.adminList(parse(adminReviewQuery, req.query)));
  },

  async moderate(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    const { status, note } = parse(moderateSchema, req.body);
    res.json({ data: await reviewService.moderate(id, status, note, req) });
  },

  async reply(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    const { text } = parse(replySchema, req.body);
    res.json({ data: await reviewService.reply(id, text, req) });
  },
};
