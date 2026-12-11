import mongoose, { Document, Schema, Types } from 'mongoose';

export type NgoVerificationStatus = 'pending' | 'verified' | 'rejected';

export interface INgo extends Document {
  user: Types.ObjectId;
  organizationName: string;
  registrationNumber: string;
  mission?: string;
  website?: string;
  contactEmail: string;
  contactPhone: string;
  address: string;
  verificationStatus: NgoVerificationStatus;
  verificationNotes?: string;
  verifiedBy?: Types.ObjectId;
  verifiedAt?: Date;
  documents: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const ngoSchema = new Schema<INgo>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    organizationName: {
      type: String,
      required: [true, 'Organization name is required'],
      trim: true,
      minlength: [2, 'Organization name must be at least 2 characters'],
      maxlength: [150, 'Organization name cannot exceed 150 characters'],
    },
    registrationNumber: {
      type: String,
      required: [true, 'Registration number is required'],
      unique: true,
      uppercase: true,
      trim: true,
      minlength: [3, 'Registration number must be at least 3 characters'],
      maxlength: [60, 'Registration number cannot exceed 60 characters'],
      index: true,
    },
    mission: {
      type: String,
      trim: true,
      maxlength: [500, 'Mission statement cannot exceed 500 characters'],
    },
    website: {
      type: String,
      trim: true,
      maxlength: [250, 'Website URL cannot exceed 250 characters'],
    },
    contactEmail: {
      type: String,
      required: [true, 'Contact email is required'],
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid contact email'],
    },
    contactPhone: {
      type: String,
      required: [true, 'Contact phone is required'],
      trim: true,
      minlength: [7, 'Contact phone must be at least 7 characters'],
      maxlength: [25, 'Contact phone cannot exceed 25 characters'],
    },
    address: {
      type: String,
      required: [true, 'Organization address is required'],
      trim: true,
      minlength: [5, 'Address must be at least 5 characters'],
      maxlength: [250, 'Address cannot exceed 250 characters'],
    },
    verificationStatus: {
      type: String,
      enum: ['pending', 'verified', 'rejected'],
      default: 'pending',
      index: true,
    },
    verificationNotes: {
      type: String,
      trim: true,
      maxlength: [500, 'Verification notes cannot exceed 500 characters'],
    },
    verifiedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    verifiedAt: {
      type: Date,
    },
    documents: [
      {
        type: Schema.Types.ObjectId,
        ref: 'Document',
      },
    ],
  },
  {
    timestamps: true,
  }
);

export const NGO = mongoose.model<INgo>('NGO', ngoSchema);
