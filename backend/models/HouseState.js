import mongoose from 'mongoose';

/** How someone left their 3D house: which doors stand open, where they were, and where each room is on the map. */
const houseStateSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  locked: Boolean, // the front door
  drawn: Boolean, // the curtains
  open: { type: [String], default: undefined }, // rooms whose door stands open, the latest last
  dark: { type: [String], default: undefined }, // rooms with the lamps off
  seen: { type: [String], default: undefined }, // rooms they have been in
  spot: { type: Object, default: undefined }, // { room, x, z, yaw }
  plots: { type: [Object], default: undefined }, // { id, parent, x, y, way, long, path, under }: each room and the way to it, in the order they were built
}, { timestamps: true });

export default mongoose.model('HouseState', houseStateSchema);
