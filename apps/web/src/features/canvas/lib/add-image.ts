import {
  createElement,
  createElementId,
  createImageElement,
  nextTopZ,
  screenToWorld,
  syncFrameMembership,
  type Point,
} from "@forma/canvas-core";
import { useCanvasStore } from "../store";
import type { BoardRuntime } from "../runtime";
import { uploadBoardImage } from "./upload-asset";

const MAX_DISPLAY_SIZE = 420;

/** Uploads image files and inserts them as Yjs image elements at a world point (or viewport centre). */
export async function addImageFilesToBoard(
  runtime: BoardRuntime,
  files: readonly File[],
  worldPoint: Point | null,
  onProgress?: (file: File, percent: number) => void,
): Promise<string[]> {
  const state = useCanvasStore.getState();
  if (!state.canEdit) return [];
  const imageFiles = files.filter((file) => file.type.startsWith("image/"));
  if (imageFiles.length === 0) return [];
  const createdIds: string[] = [];
  for (let index = 0; index < imageFiles.length; index += 1) {
    const file = imageFiles[index] as File;
    const asset = await uploadBoardImage(runtime.boardId, file, {
      onProgress: (percent) => onProgress?.(file, percent),
    });
    const latest = useCanvasStore.getState();
    const center =
      worldPoint ??
      screenToWorld(
        { x: latest.stageSize.width / 2, y: latest.stageSize.height / 2 },
        latest.viewport,
      );
    const scale = Math.min(1, MAX_DISPLAY_SIZE / Math.max(asset.width, asset.height));
    const width = Math.max(1, Math.round(asset.width * scale));
    const height = Math.max(1, Math.round(asset.height * scale));
    const offset = index * 24;
    const id = createElementId();
    const element = createImageElement({
      id,
      x: Math.round((center.x - width / 2 + offset) * 100) / 100,
      y: Math.round((center.y - height / 2 + offset) * 100) / 100,
      z: nextTopZ(runtime.doc),
      assetId: asset.id,
      naturalWidth: asset.width,
      naturalHeight: asset.height,
      width,
      height,
    });
    runtime.history.stopCapturing();
    createElement(runtime.doc, element);
    syncFrameMembership(runtime.doc, [id]);
    runtime.history.stopCapturing();
    runtime.notifyLocalEdit();
    createdIds.push(id);
  }
  if (createdIds.length > 0) {
    useCanvasStore.getState().setSelection(createdIds);
  }
  return createdIds;
}
