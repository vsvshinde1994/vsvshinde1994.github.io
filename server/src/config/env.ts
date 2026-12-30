import "dotenv/config";

export const env = {
  port: Number(process.env.PORT ?? 4000),
  mongodbUri:
    process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/vishal-portfolio",
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:3000",
  draftApiKey: process.env.DRAFT_API_KEY?.trim() || "",
};
