import crypto from "crypto";
import Event from "../models/Event.js";

const newCode = () => crypto.randomInt(0, 10000).toString().padStart(4, "0");

export async function migrateLegacyEventLifecycle() {
  const collectionExists = await Event.db.db
    .listCollections({ name: Event.collection.collectionName })
    .hasNext();
  if (!collectionExists) return;

  const indexes = await Event.collection.indexes();
  for (const index of indexes) {
    if (
      index.key?.meetingCode &&
      index.unique &&
      (index.sparse || !index.partialFilterExpression)
    ) {
      await Event.collection.dropIndex(index.name);
    }
  }

  const events = await Event.collection
    .find({
      status: { $nin: ["completed", "cancelled"] },
    })
    .project({
      _id: 1,
      status: 1,
      durationHours: 1,
      updatedAt: 1,
      createdAt: 1,
      meetingCode: 1,
      acceptedAt: 1,
      startedAt: 1,
      endsAt: 1,
    })
    .sort({ createdAt: 1 })
    .toArray();

  const reservedCodes = new Set(
    events
      .map((event) => event.meetingCode)
      .filter((code) => typeof code === "string" && /^\d{4}$/.test(code)),
  );
  const usedCodes = new Set();
  for (const event of events) {
    const updates = {};
    let code = event.meetingCode;
    if (typeof code !== "string" || !/^\d{4}$/.test(code) || usedCodes.has(code)) {
      let code;
      do {
        code = newCode();
      } while (reservedCodes.has(code) || usedCodes.has(code));
      updates.meetingCode = code;
      reservedCodes.add(code);
    }
    usedCodes.add(updates.meetingCode || event.meetingCode);

    const acceptedAt =
      event.acceptedAt ||
      (["accepted", "ongoing"].includes(event.status)
        ? event.updatedAt || event.createdAt || new Date()
        : null);
    if (acceptedAt && !event.acceptedAt) updates.acceptedAt = acceptedAt;
    const startedAt = event.startedAt || (event.status === "ongoing" ? acceptedAt : null);
    if (startedAt && !event.startedAt) updates.startedAt = startedAt;
    if (event.status === "accepted" && event.endsAt) {
      updates.endsAt = null;
    } else if (event.status === "ongoing" && startedAt) {
      const endFromStart = new Date(
        new Date(startedAt).getTime() + (event.durationHours || 2) * 60 * 60 * 1000,
      );
      if (!event.endsAt || new Date(event.endsAt).getTime() !== endFromStart.getTime()) {
        updates.endsAt = endFromStart;
      }
    }

    if (Object.keys(updates).length) {
      await Event.collection.updateOne({ _id: event._id }, { $set: updates });
    }
  }

  await Event.collection.updateMany(
    { status: { $in: ["completed", "cancelled"] }, meetingCode: { $exists: true } },
    { $set: { meetingCode: null } },
  );
  await Event.createIndexes();
}
