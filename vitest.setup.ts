import { afterEach } from "vitest";

import { forgetAnswers } from "@/lib/query-client";

/** One case's answers are not the next one's. */
afterEach(forgetAnswers);
