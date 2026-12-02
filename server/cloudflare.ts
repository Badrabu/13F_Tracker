// Worker entry. Express keeps handling the routes; httpServerHandler is the
// required default export so Wrangler treats this as a module worker.
import { httpServerHandler } from "cloudflare:node";
import { boot, httpServer } from "./index";

await boot();
export default httpServerHandler(httpServer);
