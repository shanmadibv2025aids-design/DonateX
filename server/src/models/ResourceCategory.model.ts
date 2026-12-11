import mongoose, { Document, Schema } from 'mongoose';

export interface IResourceCategory extends Document {
  name: string;
  slug: string;
  description?: string;
  requiresExpiry: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const resourceCategorySchema = new Schema<IResourceCategory>(
  {
    name: {
      type: String,
      required: [true, 'Category name is required'],
      unique: true,
      trim: true,
      maxlength: [80, 'Category name cannot exceed 80 characters'],
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      maxlength: [300, 'Description cannot exceed 300 characters'],
    },
    requiresExpiry: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

export const ResourceCategory = mongoose.model<IResourceCategory>(
  'ResourceCategory',
  resourceCategorySchema
);
