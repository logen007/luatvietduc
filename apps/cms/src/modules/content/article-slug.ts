export const temporaryArticleSlugPrefix = 'bai-viet-nhap-';

export function isTemporaryArticleSlug(slug: string) {
  return /^bai-viet-nhap-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(slug);
}
