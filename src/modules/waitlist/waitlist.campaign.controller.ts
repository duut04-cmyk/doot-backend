import type { NextFunction, Request, Response } from "express";
import { AppError } from "../../core/errors/app-error.js";
import { ErrorCodes } from "../../core/errors/error-codes.js";
import {
  IDEMPOTENCY_HEADER,
  MAX_IDEMPOTENCY_KEY_LENGTH,
} from "../delivery/delivery.constants.js";
import type {
  CampaignIdParams,
  CreateLaunchCampaignBody,
  WaitlistPaginationQuery,
} from "./waitlist.admin.schema.js";
import {
  waitlistCampaignService,
  type WaitlistCampaignService,
} from "./waitlist.campaign.service.js";

function requireUser(req: Request) {
  if (!req.user) {
    throw new AppError("Authentication required.", {
      statusCode: 401,
      code: ErrorCodes.UNAUTHORIZED,
    });
  }
  return req.user;
}

function readOptionalIdempotencyKey(req: Request): string | undefined {
  const raw = req.header(IDEMPOTENCY_HEADER)?.trim();
  if (!raw) {
    return undefined;
  }
  if (raw.length > MAX_IDEMPOTENCY_KEY_LENGTH) {
    throw new AppError("Idempotency-Key is too long.", {
      statusCode: 400,
      code: ErrorCodes.VALIDATION_ERROR,
    });
  }
  return raw;
}

export class WaitlistCampaignController {
  constructor(
    private readonly service: WaitlistCampaignService = waitlistCampaignService,
  ) {}

  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = requireUser(req);
      const result = await this.service.createCampaign({
        adminUserId: user.id,
        body: req.body as CreateLaunchCampaignBody,
        idempotencyKey: readOptionalIdempotencyKey(req),
      });
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  };

  start = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      requireUser(req);
      const { id } = req.params as unknown as CampaignIdParams;
      const result = await this.service.startCampaign(id);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      requireUser(req);
      const result = await this.service.listCampaigns(
        req.query as unknown as WaitlistPaginationQuery,
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  getById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      requireUser(req);
      const { id } = req.params as unknown as CampaignIdParams;
      const result = await this.service.getCampaign(
        id,
        req.query as unknown as WaitlistPaginationQuery,
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  retryFailed = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      requireUser(req);
      const { id } = req.params as unknown as CampaignIdParams;
      const result = await this.service.retryFailedCampaignRecipients(id);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };
}

export const waitlistCampaignController = new WaitlistCampaignController();
