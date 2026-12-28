import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema({
  timestamp: { type: Date, default: Date.now, index: true },
  level: { type: String, enum: ['INFO', 'WARN', 'ERROR'], default: 'INFO' },
  event: { type: String, required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  user: String,
  ip: String,
  device: String,
  message: String,
  sealed: String, // the message, encrypted, when it names something in the vault
  app: String, // the AI app that did this, if one did
});

export default mongoose.model('AuditLog', auditLogSchema);
