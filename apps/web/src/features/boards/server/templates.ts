import * as Y from "yjs";
import {
  createConnectorElement,
  createElement,
  createShapeElement,
  createStickyElement,
  createTextElement,
  initDocument,
  nextTopZ,
  type CanvasElement,
} from "@forma/canvas-core";
import { encodeDocumentState } from "@forma/collaboration";
import type { BoardTemplateId } from "@forma/shared";

type AddElement = (build: (z: string) => CanvasElement) => void;

function buildDoc(build: (add: AddElement) => void): Uint8Array {
  const doc = new Y.Doc();
  try {
    initDocument(doc);
    const add: AddElement = (builder) => {
      createElement(doc, builder(nextTopZ(doc)));
    };
    build(add);
    return encodeDocumentState(doc);
  } finally {
    doc.destroy();
  }
}

function brainstorm(): Uint8Array {
  return buildDoc((add) => {
    add((z) =>
      createTextElement({
        id: "tpl-title",
        x: 80,
        y: 40,
        z,
        width: 620,
        text: "Brainstorm",
        style: { fontSize: 40 },
      }),
    );
    add((z) =>
      createTextElement({
        id: "tpl-subtitle",
        x: 80,
        y: 110,
        z,
        width: 720,
        text: "Add one idea per sticky note, then group and connect related thoughts.",
        style: { fontSize: 16, textColor: "#64748B" },
      }),
    );
    const prompts = [
      { id: "tpl-s1", x: 80, y: 200, text: "What problem are we solving?", fill: "#FEF3C7" },
      { id: "tpl-s2", x: 300, y: 200, text: "Who feels this pain most?", fill: "#DBEAFE" },
      { id: "tpl-s3", x: 520, y: 200, text: "What would a great outcome look like?", fill: "#DCFCE7" },
      { id: "tpl-s4", x: 740, y: 200, text: "What ideas should we explore?", fill: "#FCE7F3" },
      { id: "tpl-s5", x: 80, y: 420, text: "Add your idea…", fill: "#FEF3C7" },
      { id: "tpl-s6", x: 300, y: 420, text: "Add your idea…", fill: "#FEF3C7" },
      { id: "tpl-s7", x: 520, y: 420, text: "Add your idea…", fill: "#FEF3C7" },
      { id: "tpl-s8", x: 740, y: 420, text: "Add your idea…", fill: "#FEF3C7" },
    ];
    for (const prompt of prompts) {
      add((z) =>
        createStickyElement({
          id: prompt.id,
          x: prompt.x,
          y: prompt.y,
          z,
          text: prompt.text,
          style: { fill: prompt.fill, stroke: "#D4D4D8", textColor: "#1F2937" },
        }),
      );
    }
  });
}

function kanban(): Uint8Array {
  return buildDoc((add) => {
    add((z) =>
      createTextElement({
        id: "tpl-title",
        x: 80,
        y: 40,
        z,
        width: 520,
        text: "Kanban board",
        style: { fontSize: 40 },
      }),
    );
    const columns = [
      { id: "tpl-col1", x: 80, label: "To do", fill: "#F1F5F9" },
      { id: "tpl-col2", x: 420, label: "In progress", fill: "#DBEAFE" },
      { id: "tpl-col3", x: 760, label: "Done", fill: "#DCFCE7" },
    ];
    for (const column of columns) {
      add((z) =>
        createShapeElement("rectangle", {
          id: column.id,
          x: column.x,
          y: 130,
          z,
          width: 300,
          height: 540,
          style: { fill: column.fill, stroke: "#CBD5E1", strokeWidth: 1.5 },
        }),
      );
      add((z) =>
        createTextElement({
          id: `${column.id}-label`,
          x: column.x + 18,
          y: 148,
          z,
          width: 260,
          text: column.label,
          style: { fontSize: 22, textColor: "#334155" },
        }),
      );
    }
    const cards = [
      { id: "tpl-card1", x: 100, y: 220, text: "Add first task" },
      { id: "tpl-card2", x: 100, y: 430, text: "Add another task" },
      { id: "tpl-card3", x: 440, y: 220, text: "Start working on it" },
      { id: "tpl-card4", x: 780, y: 220, text: "Done — celebrate" },
    ];
    for (const card of cards) {
      add((z) =>
        createStickyElement({
          id: card.id,
          x: card.x,
          y: card.y,
          z,
          width: 260,
          height: 150,
          text: card.text,
          style: { fill: "#FFFFFF", stroke: "#CBD5E1", textColor: "#1F2937", fontSize: 16 },
        }),
      );
    }
  });
}

function retro(): Uint8Array {
  return buildDoc((add) => {
    add((z) =>
      createTextElement({
        id: "tpl-title",
        x: 80,
        y: 40,
        z,
        width: 520,
        text: "Retrospective",
        style: { fontSize: 40 },
      }),
    );
    const sections = [
      { id: "tpl-retro1", x: 80, label: "What went well", fill: "#DCFCE7", stroke: "#16A34A", noteFill: "#F0FDF4" },
      { id: "tpl-retro2", x: 420, label: "What to improve", fill: "#FEF3C7", stroke: "#D97706", noteFill: "#FFFBEB" },
      { id: "tpl-retro3", x: 760, label: "Action items", fill: "#DBEAFE", stroke: "#2563EB", noteFill: "#EFF6FF" },
    ];
    for (const section of sections) {
      add((z) =>
        createShapeElement("rectangle", {
          id: section.id,
          x: section.x,
          y: 130,
          z,
          width: 300,
          height: 540,
          style: { fill: section.fill, stroke: section.stroke, strokeWidth: 1.5 },
        }),
      );
      add((z) =>
        createTextElement({
          id: `${section.id}-label`,
          x: section.x + 18,
          y: 148,
          z,
          width: 260,
          text: section.label,
          style: { fontSize: 22, textColor: "#1F2937" },
        }),
      );
      add((z) =>
        createStickyElement({
          id: `${section.id}-note`,
          x: section.x + 20,
          y: 220,
          z,
          width: 260,
          height: 170,
          text: "Add a note…",
          style: { fill: section.noteFill, stroke: "#D4D4D8", textColor: "#1F2937" },
        }),
      );
    }
  });
}

function flow(): Uint8Array {
  return buildDoc((add) => {
    add((z) =>
      createTextElement({
        id: "tpl-title",
        x: 80,
        y: 40,
        z,
        width: 520,
        text: "Flowchart",
        style: { fontSize: 40 },
      }),
    );
    add((z) =>
      createShapeElement("rectangle", {
        id: "tpl-step1",
        x: 100,
        y: 240,
        z,
        width: 200,
        height: 100,
        style: { fill: "#FFFFFF", stroke: "#4F46E5", strokeWidth: 2 },
      }),
    );
    add((z) =>
      createTextElement({
        id: "tpl-step1-label",
        x: 120,
        y: 268,
        z,
        width: 160,
        text: "Start",
        style: { fontSize: 20 },
      }),
    );
    add((z) =>
      createShapeElement("diamond", {
        id: "tpl-decision",
        x: 400,
        y: 220,
        z,
        width: 200,
        height: 140,
        style: { fill: "#FEF9C3", stroke: "#D97706", strokeWidth: 2 },
      }),
    );
    add((z) =>
      createTextElement({
        id: "tpl-decision-label",
        x: 440,
        y: 270,
        z,
        width: 120,
        text: "Decision?",
        style: { fontSize: 18 },
      }),
    );
    add((z) =>
      createShapeElement("ellipse", {
        id: "tpl-end",
        x: 700,
        y: 240,
        z,
        width: 200,
        height: 100,
        style: { fill: "#DCFCE7", stroke: "#16A34A", strokeWidth: 2 },
      }),
    );
    add((z) =>
      createTextElement({
        id: "tpl-end-label",
        x: 740,
        y: 268,
        z,
        width: 120,
        text: "Done",
        style: { fontSize: 20 },
      }),
    );
    add((z) =>
      createConnectorElement({
        id: "tpl-conn1",
        z,
        start: { elementId: "tpl-step1", x: 300, y: 290 },
        end: { elementId: "tpl-decision", x: 400, y: 290 },
      }),
    );
    add((z) =>
      createConnectorElement({
        id: "tpl-conn2",
        z,
        start: { elementId: "tpl-decision", x: 600, y: 290 },
        end: { elementId: "tpl-end", x: 700, y: 290 },
      }),
    );
  });
}

/** Builds the initial persisted Yjs state for a new board template. */
export function createTemplateDocumentState(template: BoardTemplateId): Uint8Array {
  switch (template) {
    case "brainstorm":
      return brainstorm();
    case "kanban":
      return kanban();
    case "retro":
      return retro();
    case "flow":
      return flow();
    case "blank":
      return buildDoc(() => undefined);
  }
}
