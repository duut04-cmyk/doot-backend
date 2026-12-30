import type { NextFunction, Request, Response } from "express";
import { getWaitlistPublicPolicy } from "./waitlist.copy.js";
import type { RegisterWaitlistBody } from "./waitlist.schema.js";
import { waitlistService, type WaitlistService } from "./waitlist.service.js";

export class WaitlistController {
  constructor(private readonly service: WaitlistService = waitlistService) {}

  policy = (_req: Request, res: Response): void => {
    res.status(200).json({ success: true, data: getWaitlistPublicPolicy() });
  };

  register = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = req.body as RegisterWaitlistBody;
      const result = await this.service.register(body);
      const statusCode = result.data.status === "REGISTERED" ? 201 : 200;
      res.status(statusCode).json(result);
    } catch (error) {
      next(error);
    }
  };
}

export const waitlistController = new WaitlistController();
