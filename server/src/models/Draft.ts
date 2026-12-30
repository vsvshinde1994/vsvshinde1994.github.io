import mongoose, { Schema, type Document } from "mongoose";

export interface DraftDocument extends Document {
  key: string;
  portfolio: Record<string, unknown>;
  updatedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const draftSchema = new Schema<DraftDocument>(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    portfolio: {
      type: Schema.Types.Mixed,
      required: true,
    },
    updatedBy: {
      type: String,
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

export const Draft =
  (mongoose.models.Draft as mongoose.Model<DraftDocument> | undefined) ??
  mongoose.model<DraftDocument>("Draft", draftSchema);
