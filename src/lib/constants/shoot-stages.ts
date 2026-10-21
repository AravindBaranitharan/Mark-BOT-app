export const SHOOT_STAGES = [
  { value: "script_planning", label: "Script Planning" },
  { value: "script_writing", label: "Script Writing" },
  { value: "shooting", label: "Shooting" },
  { value: "editing", label: "Editing" },
  { value: "quality_control", label: "Quality Control" },
  { value: "delivery", label: "Delivery" },
] as const;

export type ShootStageValue = (typeof SHOOT_STAGES)[number]["value"];

export const SHOOT_STAGE_VALUES = SHOOT_STAGES.map((s) => s.value);
