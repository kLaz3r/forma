export const BOARD_TEMPLATE_IDS = ["blank", "brainstorm", "kanban", "retro", "flow"] as const;
export type BoardTemplateId = (typeof BOARD_TEMPLATE_IDS)[number];

export interface BoardTemplateInfo {
  id: BoardTemplateId;
  name: string;
  description: string;
}

export const BOARD_TEMPLATES: readonly BoardTemplateInfo[] = [
  { id: "blank", name: "Blank board", description: "Start from an empty canvas." },
  {
    id: "brainstorm",
    name: "Brainstorm",
    description: "Sticky notes and prompts to collect ideas.",
  },
  {
    id: "kanban",
    name: "Kanban",
    description: "To do, doing and done columns with starter stickies.",
  },
  {
    id: "retro",
    name: "Retrospective",
    description: "What went well, what to improve and action items.",
  },
  {
    id: "flow",
    name: "Flowchart",
    description: "Connected steps and a decision point.",
  },
];
