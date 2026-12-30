import { timingSafeEqual } from "node:crypto";
import { Router, type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import { env } from "../config/env";
import { Draft } from "../models/Draft";

const draftKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9_-]+$/, "Invalid draft key format");

const saveDraftSchema = z.object({
  portfolio: z
    .record(z.string(), z.unknown())
    .refine((obj) => "profile" in obj, {
      message: "portfolio object must include a profile field",
    }),
  updatedBy: z.string().trim().min(1).max(120).optional(),
});

function requireApiKey(req: Request, res: Response, next: NextFunction): void {
  if (!env.draftApiKey) {
    if (process.env.NODE_ENV === "production") {
      res.status(503).json({ error: "Server misconfiguration: DRAFT_API_KEY is required" });
      return;
    }
    next();
    return;
  }

  const provided = req.header("x-api-key") ?? "";
  const providedBuf = Buffer.from(provided);
  const expectedBuf = Buffer.from(env.draftApiKey);
  if (
    providedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(providedBuf, expectedBuf)
  ) {
    res.status(401).json({ error: "Unauthorized: invalid or missing API key" });
    return;
  }

  next();
}

function parseDraftKey(rawKey: unknown, res: Response): string | null {
  const parsed = draftKeySchema.safeParse(rawKey);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid draft key" });
    return null;
  }
  return parsed.data;
}

export const draftRoutes = Router();

draftRoutes.use(requireApiKey);

draftRoutes.get("/:key", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const key = parseDraftKey(req.params.key, res);
    if (!key) return;
    const draft = await Draft.findOne({ key }).lean();

    if (!draft) {
      res.status(404).json({ error: "Draft not found" });
      return;
    }

    res.json({
      key: draft.key,
      portfolio: draft.portfolio,
      updatedBy: draft.updatedBy ?? null,
      updatedAt: draft.updatedAt,
    });
  } catch (err) {
    next(err);
  }
});

draftRoutes.put("/:key", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const key = parseDraftKey(req.params.key, res);
    if (!key) return;
    const parsed = saveDraftSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid draft payload",
        details: parsed.error.flatten(),
      });
      return;
    }

    const draft = await Draft.findOneAndUpdate(
      { key },
      {
        $set: {
          portfolio: parsed.data.portfolio,
          ...(parsed.data.updatedBy ? { updatedBy: parsed.data.updatedBy } : {}),
        },
      },
      { new: true, upsert: true, runValidators: true }
    ).lean();

    res.json({
      key: draft.key,
      portfolio: draft.portfolio,
      updatedBy: draft.updatedBy ?? null,
      updatedAt: draft.updatedAt,
    });
  } catch (err) {
    next(err);
  }
});

draftRoutes.delete("/:key", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const key = parseDraftKey(req.params.key, res);
    if (!key) return;
    const deleted = await Draft.findOneAndDelete({ key }).lean();

    if (!deleted) {
      res.status(404).json({ error: "Draft not found" });
      return;
    }

    res.json({ deleted: true, key });
  } catch (err) {
    next(err);
  }
});
