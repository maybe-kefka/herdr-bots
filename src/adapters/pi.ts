import pi from "@herdr-bots/bots/adapters/pi";
import { piObservability } from "./pi/session.js";

export default { ...pi, observability: piObservability };
