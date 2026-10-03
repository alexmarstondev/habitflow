export const GOAL_CATEGORIES: [string, string][] = [
  ['learning', 'یادگیری'], ['coding', 'کدنویسی'], ['health', 'سلامت'],
  ['mind', 'ذهن'], ['language', 'زبان'], ['work', 'کار'],
  ['creative', 'خلاقیت'], ['other', 'سایر'],
]

export function goalCategoryLabel(category?: string | null): string {
  return GOAL_CATEGORIES.find(([key]) => key === category)?.[1] ?? ''
}
