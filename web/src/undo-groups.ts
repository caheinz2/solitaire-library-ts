// Undo bookkeeping for auto-play. One group per undoable action: a player
// move plus the auto-play moves it set off, so a single undo takes back the
// whole thing. The deal's own auto-play (aces going up before the player
// has moved) gets an uncounted group that undo never takes back.

export type UndoGroup = { coreMoves: number; counted: boolean };

export class UndoGroups {
  private readonly groups: UndoGroup[];

  constructor(groups: ReadonlyArray<UndoGroup> = []) {
    this.groups = groups.map((group) => ({ ...group }));
  }

  // A copy for saving; `new UndoGroups(saved)` restores it.
  toJSON(): UndoGroup[] {
    return this.groups.map((group) => ({ ...group }));
  }

  startPlayerMove(): void {
    this.groups.push({ coreMoves: 1, counted: true });
  }

  startDeal(): void {
    this.groups.push({ coreMoves: 0, counted: false });
  }

  // An auto-play move joins the action that set it off.
  addAutoMove(): void {
    const group = this.groups.at(-1);
    if (group) group.coreMoves += 1;
  }

  // Auto-play stopped: a deal group that never moved anything is dropped.
  closeAutoPlay(): void {
    if (this.groups.at(-1)?.coreMoves === 0) this.groups.pop();
  }

  get canUndo(): boolean {
    return this.groups.at(-1)?.counted === true;
  }

  // The group to undo (removed from the stack), or null if there is none.
  takeUndo(): UndoGroup | null {
    return this.canUndo ? (this.groups.pop() ?? null) : null;
  }

  // How many core moves lead to each position UNDO can go back to, the
  // earliest first, ending with the current one.
  boundaries(): number[] {
    let coreMoves = 0;
    const reached = this.groups.map((group) => (coreMoves += group.coreMoves));
    // Undo never takes the deal's own auto-play back, so without one the
    // first position is the deal itself.
    return this.groups[0]?.counted === false ? reached : [0, ...reached];
  }
}

// Takes back the last `times` undoable actions, or as many as there are.
// Returns how many that was. REWIND (issue #66) is this with a bigger number,
// so it can't come out any different from pressing UNDO that often.
export const takeBack = (
  game: { undo: () => boolean },
  groups: UndoGroups,
  times: number,
): number => {
  let taken = 0;
  while (taken < times) {
    const group = groups.takeUndo();
    if (!group) break;
    for (let move = 0; move < group.coreMoves; move += 1) game.undo();
    taken += 1;
  }
  return taken;
};
