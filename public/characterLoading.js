// Keep at most two character downloads/parses in flight on mobile. Each worker
// starts the next model as soon as its own load settles, without waiting for a
// whole batch. A failed model never prevents the remaining characters loading.
export async function loadCharacterQueue(names, loadCharacter) {
  if (!Array.isArray(names)) throw new TypeError('Character names must be an array.');
  if (typeof loadCharacter !== 'function') throw new TypeError('A character loader function is required.');

  const pending = names.slice();
  const results = new Array(pending.length);
  let next = 0;

  async function worker() {
    while (next < pending.length) {
      const index = next++;
      const name = pending[index];
      try {
        const value = await loadCharacter(name);
        results[index] = { name, status: 'fulfilled', value };
      } catch (reason) {
        results[index] = { name, status: 'rejected', reason };
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(2, pending.length) }, worker));
  return results;
}
