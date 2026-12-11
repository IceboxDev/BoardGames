// TEMP 2026-12-07 (delete after the pub quiz): no reloads pushed to the quiz phone by other sessions' edits.
import { mergeConfig } from "vite";
import base from "./vite.config";
export default mergeConfig(base, { server: { hmr: false, watch: { ignored: ["**/*"] } } });
