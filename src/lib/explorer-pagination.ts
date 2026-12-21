export function getExplorerPagination(totalRows: number, requestedPage: number, pageSize: number) {
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
  const page = Math.min(Math.max(1, requestedPage), totalPages);
  return {
    page,
    pageSize,
    totalPages,
    start: (page - 1) * pageSize,
    end: page * pageSize,
  };
}
