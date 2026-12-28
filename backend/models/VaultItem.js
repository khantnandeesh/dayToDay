import mongoose from 'mongoose';

const vaultItemSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, required: true, default: 'custom' },
    // AES-GCM ciphertext made in the browser: { title, fields, tags, notes }
    encryptedData: { type: String, required: true },
    iv: { type: String, required: true },
    isFavorite: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export default mongoose.model('VaultItem', vaultItemSchema);
