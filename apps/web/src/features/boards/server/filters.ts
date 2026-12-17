export interface InitialBoardFilters {
  query: string;
  sort: "recent" | "name" | "created";
  favorites: boolean;
  archived: boolean;
  page: number;
}

export const BOARD_PAGE_LIMIT = 9;

type SearchParams = Record<string, string | string[] | undefined>;

function single(params: SearchParams, key: string): string | undefined {
  const value = params[key];
  return typeof value === "string" ? value : undefined;
}

/** Parses dashboard/workspace URL filters into typed state + query options. */
export function readDashboardFilters(params: SearchParams): InitialBoardFilters {
  const query = (single(params, "q") ?? "").trim().slice(0, 100);
  const sortRaw = single(params, "sort");
  const sort = sortRaw === "name" || sortRaw === "created" ? sortRaw : "recent";
  const favorites = single(params, "favorite") === "true";
  const archived = single(params, "archived") === "true";
  const parsedPage = Number.parseInt(single(params, "page") ?? "1", 10);
  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? Math.min(parsedPage, 10_000) : 1;
  return { query, sort, favorites, archived, page };
}

export function dashboardListOptions(filters: InitialBoardFilters) {
  return {
    page: filters.page,
    limit: BOARD_PAGE_LIMIT,
    q: filters.query.length > 0 ? filters.query : undefined,
    sort: filters.sort,
    favorite: filters.favorites ? ("true" as const) : undefined,
    archived: filters.archived ? ("true" as const) : undefined,
  };
}
