import mongoose, { Document as MongooseDocument, Schema, Types } from 'mongoose';

export type DocumentPurpose =
  | 'donation_image'
  | 'ngo_verification'
  | 'distribution_evidence'
  | 'rag_attachment';

export interface IDocument extends MongooseDocument {
  uploadedBy: Types.ObjectId;
  tenantId: string;
  purpose: DocumentPurpose;
  donation?: Types.ObjectId;
  ngo?: Types.ObjectId;
  distribution?: Types.ObjectId;
  originalName: string;
  fileName: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  storageProvider: 'cloudinary' | 'local';
  storageKey: string;
  url: string;
  extractedText?: string;
  pineconeIndexed: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const documentSchema = new Schema<IDocument>(
  {
    uploadedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    tenantId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    purpose: {
      type: String,
      enum: ['donation_image', 'ngo_verification', 'distribution_evidence', 'rag_attachment'],
      required: true,
      index: true,
    },
    donation: {
      type: Schema.Types.ObjectId,
      ref: 'Donation',
      index: true,
    },
    ngo: {
      type: Schema.Types.ObjectId,
      ref: 'NGO',
      index: true,
    },
    distribution: {
      type: Schema.Types.ObjectId,
      ref: 'Distribution',
      index: true,
    },
    originalName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    fileName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 150,
    },
    mimeType: {
      type: String,
      required: true,
      trim: true,
    },
    extension: {
      type: String,
      required: true,
      trim: true,
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
    },
    storageProvider: {
      type: String,
      enum: ['cloudinary', 'local'],
      required: true,
    },
    storageKey: {
      type: String,
      required: true,
      trim: true,
    },
    url: {
      type: String,
      required: true,
      trim: true,
    },
    extractedText: {
      type: String,
    },
    pineconeIndexed: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

documentSchema.index({ ngo: 1, purpose: 1, createdAt: -1 });
documentSchema.index({ donation: 1, createdAt: -1 });
documentSchema.index({ tenantId: 1, createdAt: -1 });

export const DocumentModel = mongoose.model<IDocument>('Document', documentSchema);
