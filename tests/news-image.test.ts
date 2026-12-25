import { describe, expect, test } from "bun:test";
import { NEWS_IMAGE_TYPES, newsImageProblem } from "../src/lib/newsImage";

const MB = 1024 * 1024;
describe("nieuwsafbeelding", () => {
  test("aanvaardt wat de opslag aanvaardt", () => {
    expect(NEWS_IMAGE_TYPES).toEqual([
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
    ]);
    for (const type of NEWS_IMAGE_TYPES)
      expect(newsImageProblem({ type, size: 5 * MB })).toBeNull();
  });
  test("legt uit dat een foto te groot is", () => {
    expect(newsImageProblem({ type: "image/jpeg", size: 5 * MB + 1 })).toBe(
      "Deze afbeelding is te groot. Kies een afbeelding van maximaal 5 MB.",
    );
  });
  test("legt uit welke bestandstypes mogen", () => {
    expect(newsImageProblem({ type: "image/heic", size: 1 })).toBe(
      "Dit bestandstype kan niet. Kies een JPG-, PNG-, WebP- of GIF-afbeelding.",
    );
  });
});
