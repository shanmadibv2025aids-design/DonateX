import mongoose, { Document, Schema, Types } from 'mongoose';

export type DonationRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface IDonationRequest extends Document {
  donation: Types.ObjectId;
  ngo: Types.ObjectId;
  requestedBy: Types.ObjectId;
  requestedQuantity: number;
  purpose: string;
  status: DonationRequestStatus;
  adminNotes?: string;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const donationRequestSchema = new Schema<IDonationRequest>(
  {
    donation: {
      type: Schema.Types.ObjectId,
      ref: 'Donation',
      required: true,
      index: true,
    },
    ngo: {
      type: Schema.Types.ObjectId,
      ref: 'NGO',
      required: true,
      index: true,
    },
    requestedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    requestedQuantity: {
      type: Number,
      required: [true, 'Requested quantity is required'],
      min: [1, 'Requested quantity must be at least 1'],
    },
    purpose: {
      type: String,
      required: [true, 'Request purpose/justification is required'],
      trim: true,
      minlength: [5, 'Purpose must be at least 5 characters'],
      maxlength: [500, 'Purpose cannot exceed 500 characters'],
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'cancelled'],
      default: 'pending',
      index: true,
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

donationRequestSchema.index({ ngo: 1, status: 1, createdAt: -1 });
donationRequestSchema.index({ donation: 1, ngo: 1, status: 1 });

export const DonationRequest = mongoose.model<IDonationRequest>(
  'DonationRequest',
  donationRequestSchema
);
