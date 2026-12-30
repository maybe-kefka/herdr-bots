import { loadTeam as coreLoadTeam, resolveMember as coreResolveMember, initTeam as coreInitTeam } from "@herdr-bots/bots/workspace";
import { bindBoardConfig } from "../config/local-config.js";

export const loadTeam = bindBoardConfig(coreLoadTeam);
export const resolveMember = bindBoardConfig(coreResolveMember);
export const initTeam = bindBoardConfig(coreInitTeam);

export { teamNames, buildTeamMember } from "@herdr-bots/bots/workspace";
export type { RoleKey, TeamMember } from "@herdr-bots/bots/workspace";
