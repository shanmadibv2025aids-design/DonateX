import mongoose, { Document, Schema, Types } from 'mongoose';

export type DistributionStatus =
  | 'Allocated'
  | 'Ready for Collection'
  | 'Collected'
  | 'Distributed';

export interface IDistributionMilestone {
  status: DistributionStatus;
  note?: string;
  scheduledCollectionAt?: Date;
  collectedByName?: string;
  evidenceNote?: string;
  evidenceUrl?: string;
  changedBy?: Types.ObjectId;
  role?: string;
  changedAt: Date;
}

export interface IDistribution extends Document {
  donation: Types.ObjectId;
  request: Types.ObjectId;
  ngo: Types.ObjectId;
  donor: Types.ObjectId;
  allocatedQuantity: number;
  status: DistributionStatus;
  scheduledCollectionAt?: Date;
  collectionDate?: Date;
  distributedAt?: Date;
  collectedByName?: string;
  beneficiarySummary?: string;
  evidenceNote?: string;
  evidenceUrl?: string;
  evidenceDocument?: Types.ObjectId;
  milestoneHistory: IDistributionMilestone[];
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const milestoneSchema = new Schema<IDistributionMilestone>(
  {
    status: {
      type: String,
      enum: ['Allocated', 'Ready for Collection', 'Collected', 'Distributed'],
      required: true,
    },
    note: { type: String, trim: true, maxlength: 500 },
    scheduledCollectionAt: { type: Date },
    collectedByName: { type: String, trim: true, maxlength: 100 },
    evidenceNote: { type: String, trim: true, maxlength: 500 },
    evidenceUrl: { type: String, trim: true, maxlength: 300 },
    changedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    role: { type: String, trim: true },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const distributionSchema = new Schema<IDistribution>(
  {
    donation: {
      type: Schema.Types.ObjectId,
      ref: 'Donation',
      required: true,
      index: true,
    },
    request: {
      type: Schema.Types.ObjectId,
      ref: 'DonationRequest',
      required: true,
      unique: true,
    },
    ngo: {
      type: Schema.Types.ObjectId,
      ref: 'NGO',
      required: true,
      index: true,
    },
    donor: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    allocatedQuantity: {
      type: Number,
      required: true,
      min: [1, 'Allocated quantity must be at least 1'],
    },
    status: {
      type: String,
      enum: ['Allocated', 'Ready for Collection', 'Collected', 'Distributed'],
      default: 'Allocated',
      index: true,
    },
    scheduledCollectionAt: {
      type: Date,
    },
    collectionDate: {
      type: Date,
    },
    distributedAt: {
      type: Date,
    },
    collectedByName: {
      type: String,
      trim: true,
      maxlength: [100, 'Collector name cannot exceed 100 characters'],
    },
    beneficiarySummary: {
      type: String,
      trim: true,
      maxlength: [500, 'Beneficiary summary cannot exceed 500 characters'],
    },
    evidenceNote: {
      type: String,
      trim: true,
      maxlength: [500, 'Evidence note cannot exceed 500 characters'],
    },
    evidenceUrl: {
      type: String,
      trim: true,
      maxlength: [300, 'Evidence URL cannot exceed 300 characters'],
    },
    evidenceDocument: {
      type: Schema.Types.ObjectId,
      ref: 'Document',
    },
    milestoneHistory: {
      type: [milestoneSchema],
      default: [],
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  {
    timestamps: true,
  }
);

distributionSchema.index({ ngo: 1, status: 1, createdAt: -1 });

export const Distribution = mongoose.model<IDistribution>('Distribution', distributionSchema);
