import type { NextFunction, Request, Response } from "express";
import {
  bookingProviderCostAdminService,
  type BookingProviderCostAdminService,
} from "./booking-provider-cost-admin.service.js";

export class BookingProviderCostAdminController {
  constructor(
    private readonly service: BookingProviderCostAdminService = bookingProviderCostAdminService,
  ) {}

  listReviewQueue = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const filter = typeof req.query.filter === "string" ? req.query.filter : "all";
      // validateRequest zod.coerce may leave page/limit as numbers on req.query.
      const pageRaw = req.query.page;
      const limitRaw = req.query.limit;
      const page =
        typeof pageRaw === "string" || typeof pageRaw === "number"
          ? Number(pageRaw)
          : 1;
      const limit =
        typeof limitRaw === "string" || typeof limitRaw === "number"
          ? Number(limitRaw)
          : 20;
      const result = await this.service.listReviewQueue({
        filter: filter as never,
        page: Number.isFinite(page) ? page : 1,
        limit: Number.isFinite(limit) ? limit : 20,
      });
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  getReviewDetail = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const result = await this.service.getReviewDetail(req.params.bookingId as string);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  reconcileFromStatement = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const result = await this.service.reconcileFromStatement({
        bookingId: req.params.bookingId as string,
        adminUserId: req.user!.id,
        requestId: req.requestId ?? "admin-provider-cost",
        reason: String(req.body?.reason ?? ""),
      });
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  resolveHold = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const result = await this.service.resolveHoldWithOperatorApproval({
        bookingId: req.params.bookingId as string,
        adminUserId: req.user!.id,
        requestId: req.requestId ?? "admin-provider-cost",
        reason: String(req.body?.reason ?? ""),
        absorbException: req.body?.absorbException === true,
      });
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };
}

export const bookingProviderCostAdminController =
  new BookingProviderCostAdminController();
