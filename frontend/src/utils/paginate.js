export const DEFAULT_PAGE_SIZE = 15;

export const paginateList = (items = [], requestedPage = 1, pageSize = DEFAULT_PAGE_SIZE) => {
  const safeList = Array.isArray(items) ? items : [];
  const totalItems = safeList.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const page = Math.min(Math.max(1, Number(requestedPage) || 1), totalPages);
  const startIndex = (page - 1) * pageSize;

  return {
    items: safeList.slice(startIndex, startIndex + pageSize),
    page,
    totalPages,
    totalItems,
    pageSize,
    startItem: totalItems === 0 ? 0 : startIndex + 1,
    endItem: Math.min(startIndex + pageSize, totalItems),
  };
};

export const buildPageNumbers = (currentPage, totalPages) => {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);

  if (left > 2) pages.push("...");
  for (let p = left; p <= right; p += 1) pages.push(p);
  if (right < totalPages - 1) pages.push("...");

  pages.push(totalPages);
  return pages;
};

