// Reads curriculum/<subject>/*.json when the app is built, so a new file there is picked up on its own.
import { setBuiltinSubjects } from "./builtin.ts";

const files = import.meta.glob("../../curriculum/*/*.json", { eager: true, import: "default" });
setBuiltinSubjects(Object.values(files));
