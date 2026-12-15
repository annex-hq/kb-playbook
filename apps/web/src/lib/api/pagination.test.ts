import { ValidationError } from "@annex-hq/auth";
import { describe, expect, test } from "vitest";
import { paginated, parsePagination } from "./pagination.ts";

const parse = (query: string) => parsePagination(new URLSearchParams(query));

describe("parsePagination", () => {
  test("defaults to a limit of 100 and an offset of 0", () => {
    expect(parse("")).toEqual({ limit: 100, offset: 0 });
  });

  test("reads limit and offset", () => {
    expect(parse("limit=25&offset=50")).toEqual({ limit: 25, offset: 50 });
  });

  test("caps the limit at 200", () => {
    expect(parse("limit=200").limit).toBe(200);
    expect(parse("limit=201").limit).toBe(200);
    expect(parse("limit=100000").limit).toBe(200);
  });

  test.each(["offset=-1", "offset=abc", "offset=1.5", "limit=0", "limit=-5", "limit=abc"])(
    "refuses %s with a ValidationError naming the field",
    (query) => {
      expect.assertions(2);
      try {
        parse(query);
      } catch (error) {
        expect(error).toBeInstanceOf(ValidationError);
        expect((error as ValidationError).fields).toEqual([query.split("=")[0]]);
      }
    },
  );
});

describe("paginated", () => {
  test("builds the list body", () => {
    expect(paginated(["a", "b"], 12, { limit: 2, offset: 4 })).toEqual({
      items: ["a", "b"],
      total: 12,
      limit: 2,
      offset: 4,
    });
  });
});
