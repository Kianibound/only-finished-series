import { Button } from '@/components/ui';
interface PaginationProps {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}

function pageWindow(page: number, totalPages: number): number[] {
  const size = 5;
  const start = Math.max(1, Math.min(page - 2, totalPages - size + 1));
  const end = Math.min(totalPages, start + size - 1);

  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

export function Pagination({
  page,
  totalPages,
  onPageChange,
}: PaginationProps) {
  if (totalPages <= 1) {
    return null;
  }

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-center gap-2"
    >
      <Button
        variant="ghost"
        size="md"
        hoverTone="emerald"
        type="button"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        Previous
      </Button>

      {pageWindow(page, totalPages).map((item) => (
        <Button
          variant={item === page ? 'primary' : 'ghost'}
          size="md"
          hoverTone="emerald"
          key={item}
          type="button"
          aria-current={item === page ? 'page' : undefined}
          onClick={() => onPageChange(item)}
        >
          {item}
        </Button>
      ))}
      <Button
        variant="ghost"
        size="md"
        hoverTone="emerald"
        type="button"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        Next
      </Button>
    </nav>
  );
}
