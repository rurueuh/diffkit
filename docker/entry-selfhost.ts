import maintenance from "../crons/maintenance";
import worker from "./entry-worker";

export default {
  ...worker,
  scheduled(
    controller: ScheduledController,
    env: Cloudflare.Env,
    ctx: ExecutionContext
  ) {
    ctx.waitUntil(maintenance(controller, env));
  },
};
