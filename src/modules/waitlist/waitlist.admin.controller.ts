import type { NextFunction, Request, Response } from "express";
import { AppError } from "../../core/errors/app-error.js";
import { ErrorCodes } from "../../core/errors/error-codes.js";
import type {
  ListWaitlistRegistrationsQuery,
  ResolveWaitlistReconciliationBody,
  WaitlistPaginationQuery,
  WaitlistRegistrationIdParams,
} from "./waitlist.admin.schema.js";
import {
  waitlistAdminService,
  type WaitlistAdminService,
} from "./waitlist.admin.service.js";
import {
  waitlistReadinessService,
  type WaitlistReadinessService,
} from "./waitlist.readiness.js";
import {
  waitlistSettingsService,
  type PatchWaitlistSettingsBody,
  type WaitlistSettingsService,
} from "./waitlist.settings.service.js";

function requireUser(req: Request) {
  if (!req.user) {
    throw new AppError("Authentication required.", {
      statusCode: 401,
      code: ErrorCodes.UNAUTHORIZED,
    });
  }
  return req.user;
}

export class WaitlistAdminController {
  constructor(
    private readonly service: WaitlistAdminService = waitlistAdminService,
    private readonly readinessService: WaitlistReadinessService = waitlistReadinessService,
    private readonly settingsService: WaitlistSettingsService = waitlistSettingsService,
  ) {}

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      requireUser(req);
      const result = await this.service.listRegistrations(
        req.query as unknown as ListWaitlistRegistrationsQuery,
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  getById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      requireUser(req);
      const { id } = req.params as unknown as WaitlistRegistrationIdParams;
      const result = await this.service.getRegistration(id);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  deleteRegistration = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      requireUser(req);
      const { id } = req.params as unknown as WaitlistRegistrationIdParams;
      const result = await this.service.deleteRegistration(id);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  stats = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      requireUser(req);
      const result = await this.service.getStats();
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  unmatchedWebhookEvents = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      requireUser(req);
      const result = await this.service.listUnmatchedDeliveryEvents(
        req.query as unknown as WaitlistPaginationQuery,
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  workerReadiness = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      requireUser(req);
      const snapshot = await this.readinessService.getSnapshot();
      res.status(200).json({ success: true, data: snapshot });
    } catch (error) {
      next(error);
    }
  };

  resolveReconciliation = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const user = requireUser(req);
      const { id } = req.params as unknown as WaitlistRegistrationIdParams;
      const result = await this.service.resolveReconciliation(
        id,
        user.id,
        req.body as ResolveWaitlistReconciliationBody,
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  retryConfirmationEmail = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      requireUser(req);
      const { id } = req.params as unknown as WaitlistRegistrationIdParams;
      const result = await this.service.retryConfirmationEmail(id);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  recoverConfirmationEmail = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const user = requireUser(req);
      const { id } = req.params as unknown as WaitlistRegistrationIdParams;
      const result = await this.service.recoverConfirmationEmail(id, user.id);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  getSettings = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const states = await this.settingsService.getSettingStates();
      res.status(200).json({
        success: true,
        data: {
          registrationEnabled: states.registrationEnabled.value,
          confirmationEmailsEnabled: states.confirmationEmailsEnabled.value,
          versions: {
            registrationEnabled: states.registrationEnabled.version,
            confirmationEmailsEnabled: states.confirmationEmailsEnabled.version,
          },
          states,
          checkedAt: new Date().toISOString(),
        },
      });
    } catch (error) {
      next(error);
    }
  };

  patchSettings = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const user = requireUser(req);
      if (!req.requestId) {
        throw new AppError("Request id is required.", {
          statusCode: 500,
          code: ErrorCodes.INTERNAL_ERROR,
        });
      }
      const result = await this.settingsService.patchSettings({
        adminUserId: user.id,
        requestId: req.requestId,
        body: req.body as PatchWaitlistSettingsBody,
      });
      res.status(200).json({
        success: true,
        data: {
          registrationEnabled: result.states.registrationEnabled.value,
          confirmationEmailsEnabled: result.states.confirmationEmailsEnabled.value,
          versions: {
            registrationEnabled: result.states.registrationEnabled.version,
            confirmationEmailsEnabled: result.states.confirmationEmailsEnabled.version,
          },
          states: result.states,
          audit: result.audit,
          checkedAt: new Date().toISOString(),
        },
      });
    } catch (error) {
      next(error);
    }
  };
}

export const waitlistAdminController = new WaitlistAdminController();
