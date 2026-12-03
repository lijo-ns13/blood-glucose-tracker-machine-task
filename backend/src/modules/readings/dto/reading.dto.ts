export interface ReadingDto {
  id: string;
  date: string;
  slot: 'MORNING' | 'AFTER_BREAKFAST' | 'AFTER_LUNCH' | 'AFTER_DINNER';
  value: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReadingPaginationDto {
  currentPage: number;
  limit: number;
  totalRecords: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}
