import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  createElement,
  createImageElement,
  cropImageElement,
  materializeElements,
  patchElement,
  readElement,
  resetImageCrop,
  serializeSvg,
} from "../src";

const ASSET_ID = "11111111-1111-4111-8111-111111111111";

describe("image elements", () => {
  it("creates image elements with sane default dimensions", () => {
    const doc = new Y.Doc();
    createElement(
      doc,
      createImageElement({
        id: "img1",
        x: 10,
        y: 20,
        z: "a1",
        assetId: ASSET_ID,
        naturalWidth: 1000,
        naturalHeight: 500,
      }),
    );
    const element = materializeElements(doc)[0];
    expect(element).toMatchObject({
      type: "image",
      assetId: ASSET_ID,
      naturalWidth: 1000,
      naturalHeight: 500,
      width: 480,
      height: 240,
    });
  });

  it("renders an SVG placeholder without an image map and an image when supplied", () => {
    const image = createImageElement({
      id: "img2",
      x: 0,
      y: 0,
      z: "a1",
      assetId: ASSET_ID,
      naturalWidth: 100,
      naturalHeight: 50,
    });
    const placeholder = serializeSvg([image]);
    expect(placeholder).toContain("<rect ");
    expect(placeholder).not.toContain("<image ");
    const withHref = serializeSvg([image], {
      images: { [ASSET_ID]: "data:image/png;base64,AAAA" },
    });
    expect(withHref).toContain("<image ");
    expect(withHref).toContain("data:image/png;base64,AAAA");
  });

  it("crops and resets an image while keeping the visible region in place", () => {
    const image = createImageElement({
      id: "img3",
      x: 0,
      y: 0,
      z: "a1",
      assetId: ASSET_ID,
      naturalWidth: 800,
      naturalHeight: 400,
      width: 400,
      height: 200,
    });
    const cropped = cropImageElement(image, { x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
    expect(cropped).toMatchObject({
      x: 100,
      y: 50,
      width: 200,
      height: 100,
      crop: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
    });

    const nested = cropImageElement(
      { ...image, ...cropped, crop: cropped.crop ?? undefined },
      { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
    );
    expect(nested).toMatchObject({
      x: 150,
      y: 75,
      width: 100,
      height: 50,
      crop: { x: 0.375, y: 0.375, width: 0.25, height: 0.25 },
    });
    expect(resetImageCrop({ ...image, ...nested, crop: nested.crop ?? undefined })).toEqual({
      x: 0,
      y: 0,
      width: 400,
      height: 200,
      crop: null,
    });
  });

  it("handles cropping rotated images", () => {
    const image = createImageElement({
      id: "img4",
      x: 0,
      y: 0,
      z: "a1",
      assetId: ASSET_ID,
      naturalWidth: 200,
      naturalHeight: 100,
      width: 200,
      height: 100,
      rotation: 90,
    });
    expect(cropImageElement(image, { x: 0, y: 0, width: 0.5, height: 1 })).toMatchObject({
      x: 50,
      y: -50,
      width: 100,
      height: 100,
    });
  });

  it("stores and removes crop data on patched elements and exports cropped SVG", () => {
    const doc = new Y.Doc();
    createElement(
      doc,
      createImageElement({
        id: "img5",
        x: 0,
        y: 0,
        z: "a1",
        assetId: ASSET_ID,
        naturalWidth: 800,
        naturalHeight: 400,
        width: 400,
        height: 200,
      }),
    );
    patchElement(doc, "img5", {
      crop: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
    });
    const cropped = readElement(doc, "img5");
    expect(cropped?.type === "image" ? cropped.crop : null).toEqual({
      x: 0.25,
      y: 0.25,
      width: 0.5,
      height: 0.5,
    });
    const svg = serializeSvg(materializeElements(doc), {
      images: { [ASSET_ID]: "data:image/png;base64,AAAA" },
    });
    expect(svg).toContain('viewBox="200 100 400 200"');

    patchElement(doc, "img5", { crop: null });
    const restored = readElement(doc, "img5");
    expect(restored?.type === "image" ? restored.crop : "missing").toBeUndefined();
  });
});
