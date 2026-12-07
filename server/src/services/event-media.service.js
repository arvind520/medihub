import mongoose from "mongoose";
import Event from "../models/Event.js";

const BUCKET_NAME = "eventMedia";
let bucket;

function getBucket() {
  const db = Event.db.db;
  if (!db) throw new Error("Database is not connected; event media is unavailable.");
  if (!bucket) bucket = new mongoose.mongo.GridFSBucket(db, { bucketName: BUCKET_NAME });
  return bucket;
}

export async function storeEventMedia(event, file, kind) {
  const fileId = new mongoose.Types.ObjectId();
  const safeName = file.originalname.replace(/[^\w.-]/g, "_").slice(-120) || "upload";
  const upload = getBucket().openUploadStream(`${fileId}_${safeName}`, {
    id: fileId,
    contentType: file.mimetype,
    metadata: {
      eventId: String(event._id),
      ownerId: event.patientId,
      kind,
    },
  });

  try {
    await new Promise((resolve, reject) => {
      upload.once("error", reject);
      upload.once("finish", resolve);
      upload.end(file.buffer);
    });
  } catch (error) {
    try {
      await deleteEventMediaFiles([fileId]);
    } catch (cleanupError) {
      console.error("Could not clean up an incomplete GridFS upload:", cleanupError.message);
    }
    throw error;
  }

  return {
    fileId,
    filename: safeName,
    contentType: file.mimetype,
    size: file.size,
  };
}

export async function openEventMedia(fileId) {
  if (!mongoose.isValidObjectId(fileId)) return null;
  const id = new mongoose.Types.ObjectId(fileId);
  const files = await getBucket().find({ _id: id }).limit(1).toArray();
  if (files.length === 0) return null;
  return { file: files[0], stream: getBucket().openDownloadStream(id) };
}

export async function deleteEventMediaFiles(fileIds) {
  const bucketInstance = getBucket();
  for (const fileId of fileIds.filter(Boolean)) {
    try {
      await bucketInstance.delete(fileId);
    } catch (error) {
      if (error.code !== 26) throw error;
    }
  }
}

export async function deleteAllEventMediaForEvent(eventId) {
  const bucketInstance = getBucket();
  const files = await bucketInstance.find({
    "metadata.eventId": String(eventId),
  }).toArray();
  await deleteEventMediaFiles(files.map((file) => file._id));
}

export async function removeEventMedia(event) {
  await deleteAllEventMediaForEvent(event._id);
  event.attachments = [];
  event.voiceNote = null;
  await event.save();
}

export async function cleanupTerminalEventMedia() {
  const terminalEvents = await Event.find({
    status: { $in: ["completed", "cancelled"] },
    $or: [
      { "attachments.0": { $exists: true } },
      { "voiceNote.fileId": { $exists: true, $ne: null } },
    ],
  }).select("_id attachments voiceNote");

  for (const event of terminalEvents) {
    await deleteAllEventMediaForEvent(event._id);
    if (event.attachments?.length || event.voiceNote?.fileId) {
      event.attachments = [];
      event.voiceNote = null;
      await event.save();
    }
  }
}
