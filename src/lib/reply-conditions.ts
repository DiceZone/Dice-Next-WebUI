import type { MatchType } from '../types/reply';

/** 限制条件：不论「全部」或「任一」都必须满足。 */
export const isRestriction = (type: MatchType) => type === 'exclude' || type === 'length';

/** 字数写作 5-20、>=5、<=20 或 5。 */
export function validLength(text: string): boolean {
  const range = /^(?:([<>]=)(\d{1,6})|(\d{1,6})(?:-(\d{1,6}))?)$/.exec(text.replace(/ /g, ''));
  return !!range && (range[4] === undefined || Number(range[3]) <= Number(range[4]));
}
