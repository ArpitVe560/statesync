import mongoose from 'mongoose'
import { STAGES } from './validate.js'

const { Schema, model } = mongoose
const { ObjectId, Mixed } = Schema.Types

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 120 },
    passwordHash: { type: String, required: true, select: false },
  },
  { timestamps: true, versionKey: false },
)

const workspaceSchema = new Schema(
  {
    _id: { type: String, required: true }, // made by the client, so workspaces can be created offline
    ownerId: { type: ObjectId, ref: 'User', required: true },
    title: { type: String, default: '', maxlength: 120 },
    state: { type: Mixed, required: true }, // { stage, widgets }
    version: { type: Number, required: true, min: 1 },
    lastPush: { type: Mixed, default: {} }, // deviceId -> { id, version }
    lastDevice: { id: String, name: String },
    deletedAt: { type: Date, default: null },
  },
  // minimize: false keeps empty objects such as "widgets: {}"
  { timestamps: true, versionKey: false, minimize: false },
)
workspaceSchema.index({ ownerId: 1, updatedAt: -1 })

const sessionSchema = new Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true },
    workspaceId: { type: String, required: true },
    deviceId: { type: String, required: true },
    deviceName: { type: String, maxlength: 60 },
    deviceKind: { type: String, enum: ['desktop', 'tablet', 'phone'], default: 'desktop' },
    lastActiveAt: { type: Date, required: true },
    workflowStage: { type: String, enum: STAGES, default: STAGES[0] },
    syncStatus: { type: String, enum: ['synced', 'pending', 'offline', 'conflict'], default: 'synced' },
    pending: { type: Number, min: 0, default: 0 },
    view: { type: Mixed }, // selection, cursor, scroll, open panel
  },
  { versionKey: false, minimize: false },
)
sessionSchema.index({ userId: 1, deviceId: 1, workspaceId: 1 }, { unique: true })
sessionSchema.index({ userId: 1, lastActiveAt: -1 })

const changeSchema = new Schema(
  {
    _id: { type: String }, // userId:operationId, so a retried push does not log twice
    userId: { type: ObjectId, ref: 'User', required: true },
    workspaceId: { type: String, required: true },
    deviceId: { type: String, required: true },
    deviceName: { type: String, maxlength: 60 },
    operation: { type: String, required: true, maxlength: 200 },
    version: { type: Number, required: true },
    timestamp: { type: Date, required: true },
  },
  { versionKey: false },
)
changeSchema.index({ userId: 1, workspaceId: 1, timestamp: -1 })

export const User = model('User', userSchema)
export const Workspace = model('Workspace', workspaceSchema)
export const Session = model('Session', sessionSchema)
export const ChangeLog = model('ChangeLog', changeSchema)
