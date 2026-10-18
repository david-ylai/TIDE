import { it } from "vitest";
import { verifyRegimentCampaign } from "./fixtures/regiment-campaign";

it(
  "V3.1 earned-gold 15-stage campaign: ranger",
  () => verifyRegimentCampaign("ranger"),
  1800000,
);
