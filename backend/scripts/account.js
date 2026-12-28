// Account recovery for whoever runs the server. Prints a one-time link to choose a new password.
//
//   npm run account -- you@example.com
//   npm run account -- old@example.com --email new@example.com --admin
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import { env } from '../config/env.js';
import { issueReset } from '../controllers/authController.js';
import User from '../models/User.js';

const [email, ...flags] = process.argv.slice(2);
const newEmail = flags.includes('--email') ? flags[flags.indexOf('--email') + 1]?.toLowerCase() : null;

await connectDB();
const user = email && (await User.findOne({ email: email.toLowerCase() }));
if (!user) {
  console.log('Usage: npm run account -- <email> [--email <new email>] [--admin] [--reset-2fa]\n\nAccounts:');
  for (const row of await User.find()) console.log(`  ${row.email}  ${row.role}${row.isActive ? '' : '  disabled'}`);
} else {
  if (newEmail) user.email = newEmail;
  if (flags.includes('--admin')) user.role = 'admin';
  if (flags.includes('--reset-2fa')) user.totp = undefined;
  user.isActive = true;
  await user.save();
  console.log(`${user.email} (${user.role})\nChoose a new password within 30 minutes:\n${env.frontendUrl}/reset-password#${await issueReset(user)}`);
}
await mongoose.disconnect();
process.exit(0);
