import mongoose, { Document, Schema, Types } from 'mongoose';
import {
  DONATION_CONDITIONS,
  DONATION_STATUSES,
  type DonationCondition,
  type DonationStatus,
} from '../config/constants';

export interface IDonationImage {
  url: string;
  publicId?: string;
  documentId?: Types.ObjectId;
}

export interface IDonationStatusHistoryEntry {
  status: DonationStatus;
  changedBy?: Types.ObjectId;
  role?: string;
  note?: string;
  changedAt: Date;
}

export interface IDonation extends Document {
  donor: Types.ObjectId;
  category: string;
  categoryRef?: Types.ObjectId;
  title: string;
  description: string;
  totalQuantity: number;
  remainingQuantity: number;
  unit: string;
  condition: DonationCondition;
  expiryDate?: Date;
  pickupLocation: string;
  images: IDonationImage[];
  status: DonationStatus;
  statusHistory: IDonationStatusHistoryEntry[];
  adminNotes?: string;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const statusHistorySchema = new Schema<IDonationStatusHistoryEntry>(
  {
    status: {
      type: String,
      enum: DONATION_STATUSES,
      required: true,
    },
    changedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    role: {
      type: String,
      trim: true,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    changedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const donationSchema = new Schema<IDonation>(
  {
    donor: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    category: {
      type: String,
      required: [true, 'Donation category is required'],
      trim: true,
      maxlength: [80, 'Category cannot exceed 80 characters'],
      index: true,
    },
    categoryRef: {
      type: Schema.Types.ObjectId,
      ref: 'ResourceCategory',
    },
    title: {
      type: String,
      required: [true, 'Resource name/title is required'],
      trim: true,
      minlength: [3, 'Title must be at least 3 characters'],
      maxlength: [140, 'Title cannot exceed 140 characters'],
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
      minlength: [10, 'Description must be at least 10 characters'],
      maxlength: [1500, 'Description cannot exceed 1500 characters'],
    },
    totalQuantity: {
      type: Number,
      required: [true, 'Quantity is required'],
      min: [1, 'Quantity must be at least 1'],
    },
    remainingQuantity: {
      type: Number,
      required: true,
      min: [0, 'Remaining quantity cannot be negative'],
    },
    unit: {
      type: String,
      required: true,
      trim: true,
      default: 'units',
      maxlength: [30, 'Unit cannot exceed 30 characters'],
    },
    condition: {
      type: String,
      enum: DONATION_CONDITIONS,
      required: true,
      default: 'Good',
    },
    expiryDate: {
      type: Date,
      index: true,
    },
    pickupLocation: {
      type: String,
      required: [true, 'Pickup location is required'],
      trim: true,
      minlength: [5, 'Pickup location must be at least 5 characters'],
      maxlength: [250, 'Pickup location cannot exceed 250 characters'],
    },
    images: [
      {
        url: { type: String, required: true },
        publicId: { type: String },
        documentId: { type: Schema.Types.ObjectId, ref: 'Document' },
      },
    ],
    status: {
      type: String,
      enum: DONATION_STATUSES,
      default: 'Pending',
      index: true,
    },
    statusHistory: {
      type: [statusHistorySchema],
      default: [],
    },
    adminNotes: {
      type: String,
      trim: true,
      maxlength: [500, 'Admin notes cannot exceed 500 characters'],
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    reviewedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

donationSchema.index({ status: 1, category: 1, createdAt: -1 });
donationSchema.index({ title: 'text', description: 'text', pickupLocation: 'text' });

export const Donation = mongoose.model<IDonation>('Donation', donationSchema);
