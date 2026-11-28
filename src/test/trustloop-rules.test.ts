import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, DEMO_MEETING_ID, isThemeVisible, monthlyTuition } from "@/lib/api";
import type { PilotInput } from "@/lib/demo-types";
const pilot: PilotInput = {
  name: "Tuition Test",
  themeId: "th2",
  risk: "Low",
  stage: "Staff first",
  credit: false,
  excludeVulnerable: true,
  capacity: 50,
  endDate: "2027-01-31",
  facts: "Calculator only; no fee.",
};
beforeEach(async () => {
  vi.useRealTimers();
  await api.reset();
});
describe("uploaded TrustLoop rules", () => {
  it("seeds Malee’s savings as 500,000 and business loan as 800,000", async () => {
    const c = await api.getCustomer("c-001");
    expect(c.aum).toBe("฿500,000");
    expect(c.products.map((x) => x.en)).toContain("Business loan ฿800,000");
  });
  it("has ten customers with exactly one control customer", async () => {
    const cs = await api.listCustomers();
    expect(cs).toHaveLength(10);
    expect(cs.filter((c) => c.control)).toHaveLength(1);
  });
  it("requires recording consent before connecting", async () => {
    await expect(api.connectCall()).rejects.toThrow("Recording consent");
    expect((await api.getDemoState()).consent.marketing).toBe(false);
  });
  it("requires review of all five sections before sending", async () => {
    await expect(api.approveSummary(DEMO_MEETING_ID)).rejects.toThrow("Review all five");
    for (const section of ["driver", "discussed", "plan", "signals", "products"])
      await api.reviewSection(section, true);
    expect((await api.approveSummary(DEMO_MEETING_ID)).status).toBe("rm_approved");
  });
  it("invalidates review when the RM edits a line", async () => {
    await api.reviewSection("actions", true);
    await api.updateSummaryItem(DEMO_MEETING_ID, "a1", "Refund ฿350 by 2 Dec");
    expect((await api.getDemoState()).reviews).toHaveLength(0);
  });
  it("requires signal checks before customer confirmation", async () => {
    await api.demoGoto(6);
    await expect(api.confirmSummary(DEMO_MEETING_ID, true)).rejects.toThrow("Check each signal");
  });
  it("privacy requires at least ten customers", () => {
    expect(isThemeVisible({ customers: 9, rms: 3 })).toBe(false);
    expect(isThemeVisible({ customers: 10, rms: 3 })).toBe(true);
  });
  it("privacy requires at least three RMs", () => {
    expect(isThemeVisible({ customers: 10, rms: 2 })).toBe(false);
    expect(isThemeVisible({ customers: 10, rms: 3 })).toBe(true);
  });
  it("cannot route privacy-suppressed insights", async () => {
    await expect(api.routeTheme("th4", "product")).rejects.toThrow("Privacy");
  });
  it("blocks high-risk pilots without sandbox approval", async () => {
    await expect(api.createPilot({ ...pilot, risk: "High" })).rejects.toThrow("BOT/OIC");
  });
  it("requires exclusion of vulnerable customers for credit pilots", async () => {
    await expect(
      api.createPilot({ ...pilot, credit: true, excludeVulnerable: false }),
    ).rejects.toThrow("Vulnerable");
  });
  it("requires a live pilot and cannot join a staff-only pilot", async () => {
    await expect(api.joinPilot("p2")).rejects.toThrow("Pilot unavailable");
    await api.joinPilot("p1");
    expect((await api.listPilots()).find((p) => p.id === "p1")?.enrolled).toBe(39);
  });
  it("keeps invoice financing unavailable", async () => {
    expect((await api.getCatalogue()).find((p) => p.id === "SME-INV")?.offered).toBe(false);
    await expect(api.respondProduct("SME-INV", "interested")).rejects.toThrow("unavailable");
  });
  it("does not resume an auto-paused product without approval", async () => {
    await api.requestResume("LIFE-INS");
    const m = (await api.getDemoState()).monitors.find((m) => m.productId === "LIFE-INS");
    expect(m?.paused).toBe(true);
    expect(m?.pending).toBe(true);
  });
  it("suppresses offers without marketing consent but leaves benefit lane open", async () => {
    await expect(api.respondProduct("EDU-SAVE", "interested")).rejects.toThrow("Marketing");
    await api.respondProduct("HARDSHIP", "interested");
    expect((await api.getDemoState()).productResponses["HARDSHIP"]).toBe("interested");
  });
  it("AI kill switch stops cues while captions continue", async () => {
    await api.demoGoto(3);
    await api.setAi(false);
    await api.demoGoto(4);
    const call = await api.getCallState(DEMO_MEETING_ID);
    expect(call.captions).toHaveLength(11);
    expect(call.cues).toHaveLength(0);
  });
  it("ending a call does not fabricate unheard transcript lines", async () => {
    await api.demoGoto(3);
    await api.startCall(DEMO_MEETING_ID);
    await api.endCall(DEMO_MEETING_ID);
    expect((await api.getCallState(DEMO_MEETING_ID)).captions).toHaveLength(0);
  });
  it("control-group customers have no recommendations", async () => {
    const control = (await api.listCustomers()).find((c) => c.control);
    if (!control) throw new Error("Missing control customer");
    expect(await api.getRecommendations(control.id)).toHaveLength(0);
  });
  it("invited cohort launch sends Malee a live invitation", async () => {
    await api.demoGoto(7);
    const p = await api.createPilot({ ...pilot, stage: "Invited cohort" });
    await api.launchPilot(p.id);
    expect((await api.listPilots()).find((x) => x.id === p.id)?.stage).toBe("Live");
    expect((await api.getDemoState()).invitation).toBe(p.id);
  });
  it("calculates tuition divided by months", () => {
    expect(monthlyTuition(60000, 6)).toBe(10000);
    expect(monthlyTuition(60000, 0)).toBe(0);
  });
  it("replays the promised refund and unfreeze request as resolved", async () => {
    await api.demoGoto(4);
    const d = await api.getDemoState();
    expect(d.asks.find((x) => x.id === "refund")?.done).toBe(true);
    expect(d.asks.find((x) => x.id === "unfreeze")?.done).toBe(true);
    expect(d.cost).toBe(0.012);
    expect(d.tokens).toBe(1240);
    expect(d.asrSeconds).toBe(94);
  });
});
