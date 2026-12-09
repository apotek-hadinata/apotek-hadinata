import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buildPageNumbers, DEFAULT_PAGE_SIZE } from "../utils/paginate";

export const Pagination = ({
  page = 1,
  totalItems = 0,
  pageSize = DEFAULT_PAGE_SIZE,
  onPageChange,
  itemLabel = "data",
}) => {
  if (totalItems <= pageSize) return null;

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startItem = (safePage - 1) * pageSize + 1;
  const endItem = Math.min(safePage * pageSize, totalItems);
  const pageNumbers = buildPageNumbers(safePage, totalPages);

  const handleGo = (nextPage) => {
    if (nextPage < 1 || nextPage > totalPages || nextPage === safePage) return;
    onPageChange(nextPage);
  };

  return (
    <div className="pg-bar" role="navigation" aria-label="Navigasi halaman">
      <span className="pg-info">
        Menampilkan <strong>{startItem}–{endItem}</strong> dari <strong>{totalItems}</strong> {itemLabel}
      </span>

      <div className="pg-controls">
        <button
          type="button"
          className="pg-btn pg-nav-btn"
          disabled={safePage <= 1}
          onClick={() => handleGo(safePage - 1)}
          aria-label="Halaman sebelumnya"
        >
          <ChevronLeft size={15} strokeWidth={1.8} />
        </button>

        {pageNumbers.map((entry, index) =>
          entry === "..." ? (
            <span key={`ellipsis-${index}`} className="pg-ellipsis" aria-hidden="true">
              ...
            </span>
          ) : (
            <button
              key={entry}
              type="button"
              className={`pg-btn ${entry === safePage ? "is-active" : ""}`}
              aria-current={entry === safePage ? "page" : undefined}
              onClick={() => handleGo(entry)}
            >
              {entry}
            </button>
          )
        )}

        <button
          type="button"
          className="pg-btn pg-nav-btn"
          disabled={safePage >= totalPages}
          onClick={() => handleGo(safePage + 1)}
          aria-label="Halaman berikutnya"
        >
          <ChevronRight size={15} strokeWidth={1.8} />
        </button>
      </div>
    </div>
  );
};

