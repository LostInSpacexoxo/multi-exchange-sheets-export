// Preload for the reproducible CLI example. Every unmatched request fails locally.
import nock from "nock";
import { mockAll } from "./fixtures.js";

nock.disableNetConnect();
mockAll();
