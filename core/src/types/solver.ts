// What a search of a deal found: a way to win it, proof that none exists, or
// neither before its node budget ran out.
export type SolveVerdict = "winnable" | "unwinnable" | "unknown";

export type SolveOptions = Readonly<{
  // How many distinct positions the search may visit before it gives up with
  // "unknown". A count rather than a time, so a deal gets the same answer on
  // every device.
  maxNodes?: number;
}>;

// A search that runs in slices, so a caller with a UI can spread the work
// over several frames.
export type DealSolver = Readonly<{
  // Searches about `nodes` more positions (a slice can run a few over).
  // Returns the verdict once there is one (and keeps returning it), or null
  // if the search should be called again.
  step: (nodes: number) => SolveVerdict | null;
  // Positions visited so far.
  readonly nodesSearched: number;
}>;
