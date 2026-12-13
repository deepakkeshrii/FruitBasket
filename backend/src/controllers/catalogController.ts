import type { Request, Response } from 'express';
import { z } from 'zod';
import { parse } from '../middleware/validate.js';
import { productService } from '../services/productService.js';
import { idParam } from '../validators/common.js';
import {
  adminProductListQuery,
  categorySchema,
  imageReorderSchema,
  newsletterSchema,
  productListQuery,
  productSchema,
  wholesalePricingSchema,
} from '../validators/catalogValidators.js';

const idOrSlug = z.object({ idOrSlug: z.string().trim().min(1).max(170).regex(/^[a-z0-9-]+$/i) });
const imageParams = z.object({ id: z.coerce.number().int().positive(), imageId: z.coerce.number().int().positive() });

export const catalogController = {
  async home(req: Request, res: Response) {
    res.json(await productService.home(req.auth));
  },

  async listProducts(req: Request, res: Response) {
    res.json(await productService.list(parse(productListQuery, req.query), req.auth));
  },

  async getProduct(req: Request, res: Response) {
    const { idOrSlug: key } = parse(idOrSlug, req.params);
    res.json({ data: await productService.get(key, req.auth) });
  },

  async relatedProducts(req: Request, res: Response) {
    const { idOrSlug: key } = parse(idOrSlug, req.params);
    res.json({ data: await productService.related(key, req.auth) });
  },

  async adminListProducts(req: Request, res: Response) {
    res.json(await productService.adminList(parse(adminProductListQuery, req.query), req.auth!));
  },

  async createProduct(req: Request, res: Response) {
    res.status(201).json({ data: await productService.create(parse(productSchema, req.body), req) });
  },

  async updateProduct(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    res.json({ data: await productService.update(id, parse(productSchema, req.body), req) });
  },

  async deleteProduct(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    await productService.deactivate(id, req);
    res.status(204).end();
  },

  async uploadImages(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    res.status(201).json({ data: await productService.addImages(id, files, req) });
  },

  async deleteImage(req: Request, res: Response) {
    const { id, imageId } = parse(imageParams, req.params);
    res.json({ data: await productService.deleteImage(id, imageId, req) });
  },

  async setPrimaryImage(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    const { primaryImageId } = parse(imageReorderSchema, req.body);
    res.json({ data: await productService.setPrimaryImage(id, primaryImageId, req) });
  },

  async getWholesalePricing(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    res.json({ data: await productService.getWholesalePricing(id) });
  },

  async setWholesalePricing(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    res.json({ data: await productService.setWholesalePricing(id, parse(wholesalePricingSchema, req.body), req) });
  },

  async listCategories(req: Request, res: Response) {
    const includeInactive = req.query.includeInactive === 'true' && !!req.auth?.isStaff;
    res.json({ data: await productService.categories(includeInactive) });
  },

  async createCategory(req: Request, res: Response) {
    res.status(201).json({ data: await productService.createCategory(parse(categorySchema, req.body), req) });
  },

  async updateCategory(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    res.json({ data: await productService.updateCategory(id, parse(categorySchema, req.body), req) });
  },

  async deleteCategory(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    await productService.deleteCategory(id, req);
    res.status(204).end();
  },

  async subscribe(req: Request, res: Response) {
    const { email } = parse(newsletterSchema, req.body);
    await productService.subscribeNewsletter(email);
    res.status(201).json({ message: 'Thanks for subscribing! Fresh offers are on their way.' });
  },
};
