import mongoose from 'mongoose';

const systemSettingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    value: { type: mongoose.Schema.Types.Mixed, required: true },
    updatedBy: String,
  },
  { timestamps: true }
);

systemSettingSchema.statics.get = async function (key, fallback) {
  const setting = await this.findOne({ key }).lean();
  return setting?.value ?? fallback;
};

systemSettingSchema.statics.set = function (key, value, updatedBy) {
  return this.updateOne({ key }, { value, updatedBy }, { upsert: true });
};

export default mongoose.model('SystemSetting', systemSettingSchema);
