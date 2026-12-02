/**
 * Deletes everything the app stores: the comdirect login (bank session, vault and master
 * password), the sync settings, the data file and the receipts. The login goes first so that no sync can book new
 * rows afterwards. Every part is attempted even when an earlier one fails; the first error is
 * thrown at the end so the UI can tell the user the reset is incomplete.
 */
function createAppReset({ session, storage, receipts, sync }) {
  return async function reset() {
    const failures = [];
    for (const part of [session, storage, receipts, sync].filter(Boolean)) {
      try {
        await part.clear();
      } catch (err) {
        failures.push(err);
      }
    }
    if (failures.length > 0) throw failures[0];
  };
}

module.exports = { createAppReset };
