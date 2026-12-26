/**
 * For `bigint` and `numeric` columns, which Postgres sends as strings. Safe for our
 * money and quantities: both stay within the digits a JavaScript number holds exactly.
 */
export const numberTransformer = {
  to: (value: number) => value,
  from: (value: string) => Number(value),
};
