import { ILike } from 'typeorm';

/** Matches text that contains `search`, ignoring case. */
export const contains = (search: string) =>
  // % and _ are wildcards in LIKE, but here they are what the user typed.
  ILike(`%${search.replace(/[\\%_]/g, '\\$&')}%`);
