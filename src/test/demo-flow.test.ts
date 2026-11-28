import { describe, expect, it } from "vitest";
import { api, DEMO_MEETING_ID } from "@/lib/api";

describe("mock demo flow", () => {
  it("shows follow-up tasks only after the customer confirms the summary", async () => {
    await api.reset();
    expect(await api.getTasks()).toHaveLength(0);
    await api.demoGoto(6);
    expect((await api.getSummary(DEMO_MEETING_ID)).status).toBe("rm_approved");
    await api.correctSignal("child_university");
    await api.correctSignal("savings", "500000");
    await api.confirmSummary(DEMO_MEETING_ID, true);
    expect((await api.getTasks()).length).toBeGreaterThan(0);
  });

  it("fast-forwards the call to ended with all cues for wrap-up", async () => {
    await api.reset();
    await api.demoGoto(4);
    const call = await api.getCallState(DEMO_MEETING_ID);
    expect(call.meeting.status).toBe("ended");
    expect(call.cues.map((c) => c.kind).sort()).toEqual([
      "confusion",
      "opportunity",
      "opportunity",
      "scam",
      "tone",
    ]);
    expect(call.cues.some((c) => c.kind === "compliance")).toBe(false);
    const d = await api.getDemoState();
    expect(d.asks.find((a) => a.id === "tuition")?.done).toBe(false);
    expect(d.guardEvents.some((g) => g.type === "PROMPT_INJECTION_IGNORED" && g.afterCaption)).toBe(true);
  });

  it("keeps the pilot invitation hidden until the pilot launches", async () => {
    await api.reset();
    for (const step of [1, 5, 7, 8]) {
      await api.demoGoto(step);
      expect((await api.getDemoState()).invitation).toBeNull();
    }
    await api.demoGoto(9);
    expect((await api.getDemoState()).invitation).toBe("p1");
  });

  it("only recommends Education Savings, never Payment Relief, for Malee", async () => {
    await api.reset();
    const recs = await api.getRecommendations("c-001");
    expect(recs.map((r) => r.productId)).toEqual(["EDU-SAVE"]);
  });
});
