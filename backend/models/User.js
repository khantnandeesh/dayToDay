import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, select: false },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    isActive: { type: Boolean, default: true },
    // Codes by email. Always on for admins and replaced by the authenticator app once that is set up.
    twoFactorEnabled: { type: Boolean, default: true },
    totp: {
      type: new mongoose.Schema(
        {
          secret: String, // encrypted
          enabled: { type: Boolean, default: false },
          lastStep: { type: Number, default: 0 },
          recoveryCodes: [String], // hashed
        },
        { _id: false }
      ),
      select: false,
    },
    knownDevices: { type: [String], select: false },
    passwordChangedAt: Date,
    lastLogin: Date,
  },
  { timestamps: true }
);

userSchema.pre('save', async function () {
  if (this.isModified('password')) this.password = await bcrypt.hash(this.password, 12);
});

userSchema.methods.comparePassword = function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

export default mongoose.model('User', userSchema);
