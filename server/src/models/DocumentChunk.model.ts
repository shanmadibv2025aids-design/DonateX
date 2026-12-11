import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IDocumentChunk extends Document {
  document: Types.ObjectId;
  tenantId: string;
  uploadedBy: Types.ObjectId;
  chunkIndex: number;
  content: string;
  embedding: number[];
  createdAt: Date;
  updatedAt: Date;
}

const documentChunkSchema = new Schema<IDocumentChunk>(
  {
    document: {
      type: Schema.Types.ObjectId,
      ref: 'Document',
      required: true,
      index: true,
    },
    tenantId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    uploadedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    chunkIndex: {
      type: Number,
      required: true,
      min: 0,
    },
    content: {
      type: String,
      required: true,
      maxlength: 2500,
    },
    embedding: {
      type: [Number],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

documentChunkSchema.index({ document: 1, chunkIndex: 1 }, { unique: true });
documentChunkSchema.index({ tenantId: 1, document: 1 });

export const DocumentChunk = mongoose.model<IDocumentChunk>(
  'DocumentChunk',
  documentChunkSchema
);
