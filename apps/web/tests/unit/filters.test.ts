import { describe, expect, it } from "vitest";
import {
  BOARD_PAGE_LIMIT,
  dashboardListOptions,
  readDashboardFilters,
} from "@/features/boards/server/filters";

describe("dashboard URL filters", () => {
  it("defaults to recent unfiltered page 1", () => {
    const filters = readDashboardFilters({});
    expect(filters).toEqual({
      query: "",
      sort: "recent",
      favorites: false,
      archived: false,
      page: 1,
    });
    expect(dashboardListOptions(filters)).toEqual({
      page: 1,
      limit: BOARD_PAGE_LIMIT,
      q: undefined,
      sort: "recent",
      favorite: undefined,
      archived: undefined,
    });
  });

  it("parses valid query parameters and ignores invalid values", () => {
    expect(
      readDashboardFilters({
        q: "  roadmap  ",
        sort: "name",
        favorite: "true",
        archived: "true",
        page: "3",
      }),
    ).toEqual({
      query: "roadmap",
      sort: "name",
      favorites: true,
      archived: true,
      page: 3,
    });
    expect(
      readDashboardFilters({ sort: "bogus", page: "-4", favorite: "yes" }),
    ).toEqual({
      query: "",
      sort: "recent",
      favorites: false,
      archived: false,
      page: 1,
    });
  });

  it("limits long queries", () => {
    const long = "x".repeat(250);
    expect(readDashboardFilters({ q: long }).query).toHaveLength(100);
  });
});
