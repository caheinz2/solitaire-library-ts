// Whether the row of buttons MORE opens is showing (issue #103). It stays open
// while the game goes on, and only the player closes it. While NO MOVES LEFT or
// YOU WIN! is up it steps aside, since on a small board it would cover part of
// it, and comes back afterwards. Opening it on top of one still works: that is
// how STATS is reached from there.

export type MoreRow = Readonly<{
  open: boolean;
  /** One of the two notices is up. */
  notice: boolean;
  /** Out of the way of that notice. */
  aside: boolean;
}>;

export const MORE_CLOSED: MoreRow = { open: false, notice: false, aside: false };

export const moreShown = (row: MoreRow): boolean => row.open && !row.aside;

export const openMore = (row: MoreRow): MoreRow => ({ ...row, open: true, aside: false });

export const closeMore = (row: MoreRow): MoreRow => ({ ...row, open: false, aside: false });

/** MORE, or LESS once it is showing. */
export const toggleMore = (row: MoreRow): MoreRow =>
  moreShown(row) ? closeMore(row) : openMore(row);

/** Called with whether a notice is up, as often as needed: only a change counts. */
export const noticeUp = (row: MoreRow, notice: boolean): MoreRow =>
  row.notice === notice ? row : { ...row, notice, aside: notice && row.open };
