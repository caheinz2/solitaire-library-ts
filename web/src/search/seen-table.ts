// The positions a search has seen: a hash table in one typed array, since a
// Map of a few million entries is far too slow and too big.
//
// Positions with the same cards in the same places can still differ in the
// waste boundary (how far the talon is drawn). Drawing is free, so from
// boundary b a position reaches b + 3, b + 6 and so on, and after a recycle
// every multiple of three. A boundary that an already seen one can draw to
// adds nothing new, so an entry keeps, for the remainders 1 and 2, the lowest
// boundary seen. The multiples of three, and the end of the talon, are
// covered by any entry at all.

const NONE = 31;

export class SeenTable {
  // Two numbers per entry: hash half B, then the top 22 bits of half A with
  // the two boundaries (5 bits each). The place in the table gives the rest
  // of A. The second number is never 0 in use, because NONE isn't.
  private readonly entries: Uint32Array;
  private mask = 0;
  private count = 0;
  private limit = 0;

  constructor(bits: number) {
    this.entries = new Uint32Array(2 << bits);
  }

  // Empties the table for a search of at most `maxNodes` positions. Small
  // searches use a small part, so there's less to clear.
  clear(maxNodes: number): void {
    let size = 1024;
    while (size < maxNodes * 1.25 && 4 * size <= this.entries.length) size *= 2;
    this.entries.fill(0, 0, 2 * size);
    this.mask = size - 1;
    this.count = 0;
    this.limit = size * 0.9;
  }

  // Too full to go on quickly.
  get isFull(): boolean {
    return this.count >= this.limit;
  }

  // Records a position and returns true if it is worth searching.
  add(hashA: number, hashB: number, drawn: number, talonSize: number): boolean {
    const { entries, mask } = this;
    const boundary = drawn === talonSize ? 0 : drawn;
    const remainder = boundary % 3;
    const b = hashB >>> 0;
    const topA = hashA >>> 10;
    let index = hashA & mask;
    for (;;) {
      const entry = entries[2 * index + 1]!;
      if (entry === 0) {
        const one = remainder === 1 ? boundary : NONE;
        const two = remainder === 2 ? boundary : NONE;
        entries[2 * index] = b;
        entries[2 * index + 1] = (topA << 10) | (one << 5) | two;
        this.count += 1;
        return true;
      }
      if (entries[2 * index] === b && entry >>> 10 === topA) {
        if (remainder === 0) return false;
        const shift = remainder === 1 ? 5 : 0;
        if (((entry >>> shift) & NONE) <= boundary) return false;
        entries[2 * index + 1] = (entry & ~(NONE << shift)) | (boundary << shift);
        return true;
      }
      index = (index + 1) & mask;
    }
  }
}
