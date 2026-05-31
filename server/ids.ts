import { customAlphabet } from "nanoid";

// Lowercase + digits: collision-resistant but easy for an LLM to read back.
const nano = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 12);

const newId = (prefix: string) => `${prefix}_${nano()}`;

export const newProjectId = () => newId("proj");
export const newTaskId = () => newId("task");
export const newLabelId = () => newId("lbl");
