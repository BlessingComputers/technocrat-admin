import { describe, expect, it } from "vitest";
import {
  MIN_PRODUCT_IMAGE_EDGE,
  isSmallProductImage,
  smallImagesNote,
} from "./image-size";

describe("isSmallProductImage", () => {
  it("flags a 500 px square supplier photo", () => {
    expect(isSmallProductImage({ width: 500, height: 500 })).toBe(true);
  });

  it("judges by the longest side, so a tall photo can pass", () => {
    expect(isSmallProductImage({ width: 600, height: 1200 })).toBe(false);
  });

  it("passes a photo exactly at the limit", () => {
    const edge = MIN_PRODUCT_IMAGE_EDGE;
    expect(isSmallProductImage({ width: edge, height: 400 })).toBe(false);
    expect(isSmallProductImage({ width: edge - 1, height: 400 })).toBe(true);
  });

  it("stays quiet until the image is measured", () => {
    expect(isSmallProductImage(undefined)).toBe(false);
    expect(isSmallProductImage({ width: 0, height: 0 })).toBe(false);
  });
});

describe("smallImagesNote", () => {
  it("uses the singular for one image", () => {
    expect(smallImagesNote(1)).toMatch(/^1 image is smaller than 1000 px/);
  });

  it("uses the plural for more", () => {
    expect(smallImagesNote(3)).toMatch(/^3 images are smaller than 1000 px/);
  });
});
