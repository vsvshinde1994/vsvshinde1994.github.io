import express, { type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import { env } from "./config/env";
import { connectDB } from "./config/db";
import { draftRoutes } from "./routes/draftRoutes";

export const app = express();

app.use(
  cors({
    origin: env.corsOrigin,
    credentials: true,
  })
);
app.use(express.json({ limit: "2mb" }));

app.get("/health", (_req: Request, res: Response) => {
  res.json({ status: "ok" });
});

app.use("/api/drafts", draftRoutes);

app.use(
  (err: unknown, _req: Request, res: Response, _next: NextFunction): void => {
    console.error("Unhandled server error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
);

async function start(): Promise<void> {
  await connectDB();
  app.listen(env.port, () => {
    console.log(`Draft server running on http://localhost:${env.port}`);
  });
}

if (require.main === module) {
  start().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}
