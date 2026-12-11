import mongoose, { ClientSession } from 'mongoose';

function isStandaloneTransactionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: number; message?: string };
  const msg = err.message ?? '';
  return (
    err.code === 20 ||
    msg.includes('Transaction numbers are only allowed on a replica set member or mongos') ||
    msg.includes('does not support retryable writes') ||
    msg.includes('Sessions are not supported')
  );
}

/**
 * Executes work inside a MongoDB ACID transaction when the connected topology
 * supports replica-set/mongos transactions, and falls back to session-less
 * atomic conditional queries on standalone/in-memory MongoDB instances.
 */
export async function runWithOptionalTransaction<T>(
  work: (session?: ClientSession) => Promise<T>
): Promise<T> {
  let session: ClientSession | null = null;
  try {
    session = await mongoose.startSession();
    session.startTransaction();
    const result = await work(session);
    await session.commitTransaction();
    return result;
  } catch (error) {
    if (session) {
      await session.abortTransaction().catch(() => undefined);
    }
    if (isStandaloneTransactionError(error)) {
      return work(undefined);
    }
    throw error;
  } finally {
    if (session) {
      await session.endSession().catch(() => undefined);
    }
  }
}
