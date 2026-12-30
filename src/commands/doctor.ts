import type { Command } from "commander";
import { registerDoctorCommand as register } from "@herdr-bots/cli/commands/doctor";
import { runDoctor } from "../runner/doctor.js";

export function registerDoctorCommand(program: Command): void {
  register(program, runDoctor);
}
