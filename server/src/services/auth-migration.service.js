import User from "../models/User.js";

export async function migrateLegacyUserAccounts() {
  const collection = User.collection;
  const collectionExists = await User.db.db
    .listCollections({ name: collection.collectionName })
    .hasNext();
  if (!collectionExists) await User.createCollection();

  const indexes = await collection.indexes();

  for (const index of indexes) {
    if (index.key?.clerkId) await collection.dropIndex(index.name);
  }

  const legacyUsers = await collection
    .find({ accountId: { $exists: false }, clerkId: { $type: "string" } })
    .project({ _id: 1, clerkId: 1 })
    .toArray();

  for (const user of legacyUsers) {
    await collection.updateOne(
      { _id: user._id },
      {
        $set: { accountId: user.clerkId, onboardingComplete: true },
        $unset: { clerkId: "" },
      },
    );
  }

  await collection.updateMany(
    { accountId: { $exists: true }, clerkId: { $exists: true } },
    { $unset: { clerkId: "" } },
  );
  await User.createIndexes();
}
