export interface TaskInput {
  eventId: string;
  kind: "TASK" | "TASK_FOLLOWUP" | "RESULT" | "BLOCKED" | "BOARD_REPLY";
  at: string;
  text: string;
}

export interface DigestRow {
  key: string;
  taskId: string;
  title: string;
  inputs: Pick<TaskInput, "eventId" | "kind">[];
  fresh: boolean;
}
