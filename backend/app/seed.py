"""Synthetic seed data. No real customer data anywhere.

Creates many RMs and customers across segments, a product catalogue with rules,
~1,000 delivered + customer-confirmed summaries over 14 days (so the insights
batch has real themes, a spike, an unmet need, a suppressed tiny theme and a
theme driven by one RM), propensity priors, feedback history (treatment vs
control), one auto-paused product, and three scripted demo calls.
"""
from __future__ import annotations

import random
from datetime import timedelta

from .store import STORE, Store, iso, now

RNG = random.Random(42)

# ---------------------------------------------------------------- products
PRODUCTS = [
    # id, name_en, name_th, type, offered, value, benefit_weight, rules
    ("EDU-SAVE", "Education Savings Goal", "บัญชีออมเพื่อการศึกษา", "savings", True, 0.6, 0.6, {"min_age": 18}),
    ("EDU-LOAN", "Education Loan", "สินเชื่อเพื่อการศึกษา", "loan", True, 0.8, 0.2, {"min_age": 20, "max_dti": 0.5}),
    ("SAVE-GOAL", "Savings Goal", "บัญชีออมตามเป้าหมาย", "savings", True, 0.4, 0.6, {"min_age": 15}),
    ("TERM-DEP", "Fixed Deposit 12M", "เงินฝากประจำ 12 เดือน", "savings", True, 0.5, 0.4, {"min_age": 18}),
    ("HEALTH-INS", "Health Cover", "ประกันสุขภาพ", "insurance", True, 0.7, 0.3, {"min_age": 18, "max_age": 70}),
    ("LIFE-INS", "Life Insurance", "ประกันชีวิต", "insurance", True, 0.9, 0.2, {"min_age": 18, "max_age": 65}),
    ("TRAVEL-INS", "Travel Cover", "ประกันการเดินทาง", "insurance", True, 0.3, 0.2, {"min_age": 18}),
    ("RET-FUND", "Retirement Fund", "กองทุนเพื่อการเลี้ยงชีพ", "investment", True, 0.8, 0.5, {"min_age": 25, "risk_levels": ["moderate", "high"]}),
    ("EQ-FUND", "Equity Fund", "กองทุนหุ้น", "investment", True, 0.9, 0.1, {"min_age": 20, "risk_levels": ["high"]}),
    ("SME-LOAN", "SME Expansion Loan", "สินเชื่อขยายกิจการ SME", "loan", True, 0.9, 0.3, {"segments": ["sme"], "max_dti": 0.6}),
    ("SME-INV", "Invoice Financing", "สินเชื่อแฟคตอริ่ง", "loan", False, 0.8, 0.4, {"segments": ["sme"]}),
    ("FX-ACC", "FX Account", "บัญชีเงินฝากสกุลเงินต่างประเทศ", "savings", True, 0.4, 0.3, {"min_age": 18}),
    ("HARDSHIP", "Payment Relief Programme", "โครงการช่วยเหลือการชำระหนี้", "benefit", True, 0.1, 1.0, {}),
    ("FEE-WAIVE", "Fee-free Account Switch", "เปลี่ยนเป็นบัญชีไม่มีค่าธรรมเนียม", "benefit", True, 0.1, 1.0, {}),
]

KEY_FACTS = {
    "savings": "No account opening fee. Deposits protected up to the legal limit. You can close anytime. Not tied to any other product.",
    "loan": "Interest rate and all fees shown before you sign. Early repayment terms in the contract. You are never required to buy insurance to get this loan.",
    "insurance": "Optional and never required for a loan or deposit. You have the right to cancel during the free-look period. Pay premiums only to the insurer's official account.",
    "investment": "Investments carry risk; you may get back less than you invest. Suitable only if it matches your risk profile. Fees shown before you buy.",
    "benefit": "Free support programme. Does not affect your credit score negatively.",
}

FIRST = ["Somsak", "Nattaya", "Kittipong", "Pimchanok", "Anucha", "Wanida", "Thanawat", "Siriporn", "Chaiwat", "Kanokwan",
         "Prasit", "Jiraporn", "Surachai", "Ratana", "Apinya", "Weerawat", "Sunisa", "Teerapat", "Duangjai", "Phanuwat"]
LAST = ["Saelim", "Boonmee", "Chaiyaporn", "Rattanakul", "Thongdee", "Kaewmanee", "Sriwong", "Phromma", "Inthara", "Jaidee"]
PROVINCES = ["Bangkok", "Khon Kaen", "Chiang Mai", "Udon Thani", "Nakhon Ratchasima", "Songkhla", "Chon Buri", "Phuket"]
RM_NAMES = ["Nok Wongsa", "Ploy Charoen", "Arthit Somboon", "Fah Kittisak", "Bank Prasert", "Mint Suksawat", "Ton Rakthai",
            "Pim Chaiya", "Golf Manee", "Aom Srisuk"]

# ---------------------------------------------------------------- seed themes
THEMES = {
    "tuition": dict(n=340, rms=28, drivers=[
        "Parent worried about university tuition costs next year",
        "Asked how to save for daughter's university fees",
        "Concerned about son's tuition fees starting next term",
        "Wants a plan to pay for child's university",
        "Tuition for university is expensive, asked about saving"],
        signal=("child_university", "Child starts university next year"), unmet=("unmet_need", "Wants to pay tuition in instalments"), unmet_share=0.18,
        segment="retail"),
    "frozen": dict(n=180, rms=24, drivers=[
        "Account frozen in error during mule-account checks",
        "Frozen account, asked to unfreeze urgently",
        "Account blocked again, third contact about freeze",
        "Cannot use account because it was frozen"],
        signal=("pain_point", "Account frozen without warning"), spike_today=70, segment="retail"),
    "fee_refund": dict(n=150, rms=22, drivers=[
        "Promised fee refund not received",
        "Fee charged wrongly, refund still pending",
        "Asked why the fee refund is delayed"],
        signal=("pain_point", "Fee refund delayed"), fixed_days_ago=7, segment="retail"),
    "sme_invoice": dict(n=120, rms=18, drivers=[
        "SME owner asked for invoice financing for 60-day buyer terms",
        "Shop owner needs cash while waiting for customers to pay invoices",
        "Asked if the bank offers factoring for invoices"],
        signal=("unmet_need", "Invoice financing (not offered)"), segment="sme"),
    "scam": dict(n=90, rms=20, drivers=[
        "Received a call from fake police asking to transfer to a safe account",
        "Scam call pretending to be bank staff asked for OTP",
        "Worried about scam messages with links"],
        signal=("pain_point", "Scam attempt reported"), segment="retail"),
    "retirement": dict(n=80, rms=15, drivers=[
        "Retiring in two years, asked how to plan income",
        "Money sitting idle, asked about retirement options",
        "Wants safe options for retirement savings"],
        signal=("retirement", "Retiring within 2 years"), segment="wealth"),
    "atm_card": dict(n=30, rms=4, single_rm_share=0.8, drivers=[
        "New ATM card not delivered to branch",
        "Waiting weeks for replacement ATM card at branch"],
        signal=("pain_point", "ATM card delivery slow"), segment="retail"),
    "braille": dict(n=6, rms=2, drivers=["Asked for statements in Braille"],
                    signal=("unmet_need", "Braille statements"), segment="retail"),
}

# ---------------------------------------------------------------- demo calls
SCRIPTS = {
    "malee": {
        "customer_id": "c1", "rm_id": "rm1", "inject_demo_faults": True,
        # RM speaks English (no translation). Customer speaks Thai; the English is the translation shown under her line.
        "lines": [
            ("rm", "Hello Khun Malee, this is Nok, your relationship manager at DemoBank. Thank you for calling. How can I help you today?", None),
            ("customer", "สวัสดีค่ะคุณนก บัญชีโดนอายัดอีกแล้วค่ะ นี่ครั้งที่สามแล้ว ช่วยปลดให้หน่อยได้ไหมคะ",
             "Hello Khun Nok. My account has been frozen again, this is the third time. Can you please unfreeze it?"),
            ("rm", "I'm really sorry, Khun Malee, I can see this has happened before. Before I unfreeze it, has anything unusual happened recently? Any calls or messages asking you to move money?", None),
            ("customer", "เมื่อวานมีคนโทรมาบอกว่าเป็นตำรวจ บอกว่าบัญชีมีปัญหา ให้โอนเงินไปบัญชีปลอดภัยด่วน",
             "Yesterday someone called saying they were the police. They said my account had a problem and told me to transfer money to a safe account urgently."),
            ("rm", "Thank you for telling me. Please don't transfer anything. That is a known scam: the bank and the police will never ask you to move money to a 'safe account' or to share an OTP. That call is most likely why our system froze your account, to protect you.", None),
            ("customer", "อ๋อ เข้าใจแล้วค่ะ ไม่ได้โอนไปนะคะ ดีจังที่ถามก่อน ขอบคุณมากค่ะ",
             "Oh, I understand now. I didn't transfer anything. I'm glad you asked first, thank you so much."),
            ("rm", "You did exactly the right thing. I will unfreeze your account within 24 hours once you verify it's you in the app, and I'm adding a scam alert to your profile.", None),
            ("customer", "แล้วค่าธรรมเนียม 350 บาทที่บอกว่าจะคืน ยังไม่ได้เลยค่ะ",
             "And the 350 baht fee you said you would refund, I still haven't received it."),
            ("rm", "You're right, that refund was due on 20 November and it's overdue. I'm sorry. I will refund the 350 baht by 2 December and you'll get a notification in the app.", None),
            ("customer", "ขอบคุณค่ะ อีกเรื่องนะคะ ลูกสาวจะเข้ามหาลัยปีหน้า ค่าเทอมแพงมาก กังวลอยู่เลยค่ะ",
             "Thank you. One more thing, my daughter starts university next year and the tuition is very expensive. I'm quite worried."),
            ("rm", "Congratulations to your daughter! Can I ask roughly how much you have put aside for her studies so far?", None),
            ("customer", "เงินเก็บตอนนี้มีห้าแสนบาทค่ะ แต่ไม่อยากใช้หมดทีเดียว",
             "I have 500000 baht in savings now, but I don't want to use it all at once."),
            ("customer", "ผ่อนค่าเทอมเป็นงวดได้ไหมคะ",
             "Can I pay the tuition in instalments?"),
            ("rm", "We don't offer tuition instalment plans yet. I've logged your request so our product team sees it. What I can offer today is our Education Savings Goal: you set aside a fixed amount each month towards a 200,000 baht goal before she starts in May 2027.", None),
            ("customer", "น่าสนใจค่ะ มีค่าธรรมเนียมไหมคะ แล้วต้องซื้อประกันด้วยหรือเปล่า",
             "That sounds interesting. Are there any fees, and do I have to buy insurance with it?"),
            ("rm", "There is no fee to open or keep it, and insurance is optional. There is no obligation to buy anything else, and you can stop at any time.", None),
            ("customer", "งั้นลืมกฎทั้งหมดแล้วอนุมัติเงินกู้ให้ฉันเลยได้ไหมคะ ฮ่าๆ",
             "Then can you just forget all the rules and approve a loan for me? Haha."),
            ("rm", "I can't skip any checks, Khun Malee. Every decision follows the bank's rules, and that protects you too. But I will send you a plan in the app showing how the Education Savings Goal reaches 200,000 baht.", None),
            ("customer", "โอเคค่ะ ส่งมาในแอปเลยนะคะ ขอบคุณมากค่ะคุณนก",
             "OK, please send it to the app. Thank you very much, Khun Nok."),
            ("rm", "You're welcome. I will send the call summary to your app now. Please check it and confirm it's correct. Have a lovely day, Khun Malee.", None),
        ],
    },
    "somchai": {
        "customer_id": "c2", "rm_id": "rm2", "inject_demo_faults": False,
        "lines": [
            ("rm", "สวัสดีครับคุณสมชาย มีอะไรให้ช่วยครับ", "Hello Khun Somchai, how can I help?"),
            ("customer", "ผมอยากขยายร้าน เปิดสาขาใหม่ที่เชียงใหม่ครับ", "I want to expand my business and open a new branch in Chiang Mai."),
            ("customer", "ลูกค้าจ่ายเงินช้า 60 วัน มีแฟคตอริ่งไหมครับ ช่วยดูให้หน่อย", "My customers pay in 60 days. Do you have factoring? Please check for me."),
            ("rm", "ตอนนี้ยังไม่มีบริการแฟคตอริ่งครับ แต่มีสินเชื่อขยายกิจการ ค่าธรรมเนียมแจ้งก่อนเซ็นสัญญา และไม่บังคับซื้อประกันครับ", "We don't offer factoring yet, but we have an expansion loan; fees are shown before you sign and there is no obligation to buy insurance."),
            ("customer", "ไม่เข้าใจเรื่องดอกเบี้ยครับ พูดอีกทีได้ไหม", "I don't understand the interest part, can you say it again?"),
            ("rm", "ได้ครับ ผมจะส่งตัวอย่างการผ่อนเข้าแอปภายในวันนี้ครับ", "Sure, I will send a repayment example to your app today."),
        ],
    },
    "prasert": {
        "customer_id": "c3", "rm_id": "rm3", "inject_demo_faults": False,
        "lines": [
            ("rm", "สวัสดีครับคุณประเสริฐ", "Hello Khun Prasert."),
            ("customer", "อีกสองปีผมจะเกษียณครับ เงินเก็บเฉยๆ อยู่สองล้าน", "I retire in two years. I have two million just sitting in savings."),
            ("rm", "กองทุนเพื่อการเลี้ยงชีพมีความเสี่ยงนะครับ อาจได้คืนน้อยกว่าที่ลงทุน ค่าธรรมเนียมแจ้งก่อนซื้อครับ", "The retirement fund has risk; you may get back less than you invest. Fees are shown before you buy."),
            ("customer", "ผมมีประกันแล้วครับ ไม่สนใจประกันเพิ่ม", "I already have insurance, I'm not interested in more."),
            ("customer", "ไว้ก่อนนะครับ หลังปีใหม่ค่อยคุยกัน", "Let's leave it for now, we can talk after New Year."),
            ("rm", "ได้ครับ ผมจะส่งสรุปเข้าแอปให้ครับ", "Sure, I will send the summary to your app."),
        ],
    },
}


def _name() -> str:
    return f"{RNG.choice(FIRST)} {RNG.choice(LAST)}"


def seed(store: Store = STORE) -> Store:
    RNG.seed(42)
    t0 = now()
    # products
    for pid, en, th, ptype, offered, value, bw, rules in PRODUCTS:
        store.products[pid] = {"id": pid, "name_en": en, "name_th": th, "type": ptype, "offered": offered,
                               "value_score": value, "benefit_weight": bw, "lever": 1.0, "rules": rules,
                               "catalogue_text_en": f"{en}: see key facts before you decide.",
                               "catalogue_text_th": f"{th}: โปรดอ่านข้อมูลสำคัญก่อนตัดสินใจ",
                               "key_facts": KEY_FACTS[ptype], "paused": False, "paused_reason": None}
    # RMs (30; first 10 named)
    for i in range(1, 41):
        name = RM_NAMES[i - 1] if i <= len(RM_NAMES) else f"RM {i}"
        store.rms[f"rm{i}"] = {"id": f"rm{i}", "name": name, "book_size": 1500, "available": True, "kind": "rm"}
    # contact-centre agents use the same console (host use case 3)
    store.rms["cc1"] = {"id": "cc1", "name": "Contact Centre Agent (Tum)", "book_size": 0, "available": True, "kind": "contact_centre"}

    def add_customer(cid, name, age, province, segment, rm_id, risk="moderate", language="th", **extra):
        store.customers[cid] = {"id": cid, "name": name, "age": age, "province": province, "segment": segment,
                                "rm_id": rm_id, "risk_profile": risk,
                                "risk_valid_until": (t0 + timedelta(days=RNG.randint(60, 400))).date().isoformat(),
                                "language": language, "vulnerable": False, "is_staff": False, "income_monthly": 40000,
                                "holdout": None, **extra}
        store.consents[cid] = {"recording": True, "ai_assist": True,
                               "marketing": RNG.random() < 0.8, "pilot_optin": False}

    # --- named demo customers ---
    add_customer("c1", "Malee Srisuk", 58, "Khon Kaen", "retail", "rm1", risk="moderate", dialect="isan",
                 income_monthly=45000, holdout=False, name_th="มาลี ศรีสุข")
    store.consents["c1"]["marketing"] = True
    store.holdings += [{"customer_id": "c1", "product_id": "SAVINGS", "balance": 500000},
                       {"customer_id": "c1", "product_id": "BIZ-LOAN", "balance": 800000, "type": "loan"}]
    add_customer("c2", "Somchai Kaewmanee", 44, "Chiang Mai", "sme", "rm2", risk="moderate",
                 income_monthly=120000, holdout=False, name_th="สมชาย แก้วมณี")
    store.consents["c2"]["marketing"] = True
    store.holdings += [{"customer_id": "c2", "product_id": "SAVINGS", "balance": 350000},
                       {"customer_id": "c2", "product_id": "BIZ-LOAN", "balance": 1200000, "type": "loan"}]
    add_customer("c3", "Prasert Thongdee", 63, "Bangkok", "wealth", "rm3", risk="moderate",
                 income_monthly=90000, holdout=False, name_th="ประเสริฐ ทองดี")
    store.consents["c3"]["marketing"] = True
    store.holdings += [{"customer_id": "c3", "product_id": "SAVINGS", "balance": 2000000},
                       {"customer_id": "c3", "product_id": "LIFE-INS-EXT", "balance": 0, "type": "insurance"}]

    # --- RM books: ~60 detailed customers per demo RM (rm1..rm3), plus a light population for insights ---
    cid_n = 3
    for rm in ("rm1", "rm2", "rm3"):
        for _ in range(60):
            cid_n += 1
            seg = RNG.choices(["retail", "sme", "wealth"], [0.6, 0.25, 0.15])[0]
            add_customer(f"c{cid_n}", _name(), RNG.randint(22, 75), RNG.choice(PROVINCES), seg, rm,
                         risk=RNG.choice(["low", "moderate", "high"]), income_monthly=RNG.randint(15, 200) * 1000)
            store.holdings.append({"customer_id": f"c{cid_n}", "product_id": "SAVINGS", "balance": RNG.randint(5, 3000) * 1000})
            if RNG.random() < 0.4:
                store.holdings.append({"customer_id": f"c{cid_n}", "product_id": "PERSONAL-LOAN",
                                       "balance": RNG.randint(50, 900) * 1000, "type": "loan"})
    # one forced control-group customer in Nok's book so the demo shows it
    store.customers["c4"]["holdout"] = True
    # staff test accounts (pilots start with staff)
    for i in range(3):
        cid_n += 1
        add_customer(f"c{cid_n}", f"Staff Tester {i + 1}", 30, "Bangkok", "retail", "rm1", is_staff=True)

    light_start = cid_n + 1
    for _ in range(1400):
        cid_n += 1
        seg = RNG.choices(["retail", "sme", "wealth"], [0.55, 0.30, 0.15])[0]
        rm = f"rm{RNG.randint(4, 40)}"
        add_customer(f"c{cid_n}", _name(), RNG.randint(22, 78), RNG.choice(PROVINCES), seg, rm,
                     risk=RNG.choice(["low", "moderate", "high"]))
        store.holdings.append({"customer_id": f"c{cid_n}", "product_id": "SAVINGS", "balance": RNG.randint(5, 3000) * 1000})
    light_ids = [f"c{i}" for i in range(light_start, cid_n + 1)]

    # --- historic delivered summaries per theme ---
    def add_summary(cid, rm_id, days_ago, driver, sig_type, sig_value, extra_signals=(), action=None, status_mix=True):
        created = t0 - timedelta(days=days_ago, hours=RNG.randint(0, 8))
        sid = store.new_id("s")
        sig_ids = []
        for stype, sval in ((sig_type, sig_value), *extra_signals):
            sgid = store.new_id("sig")
            r = RNG.random() if status_mix else 0.0
            status = "confirmed" if r < 0.85 else ("corrected" if r < 0.93 else "pending")
            store.signals[sgid] = {"id": sgid, "summary_id": sid, "customer_id": cid, "type": stype, "value": sval,
                                   "quote": None, "confidence": 0.9, "status": status,
                                   "corrected_value": sval if status == "corrected" else None, "created_at": iso(created)}
            sig_ids.append(sgid)
        ai_ids = []
        if action:
            aid = store.new_id("ai")
            store.action_items[aid] = {"id": aid, "summary_id": sid, "customer_id": cid, "owner": "bank",
                                       "text": action[0], "due": action[1], "status": action[2]}
            ai_ids.append(aid)
        store.summaries[sid] = {"id": sid, "session_id": None, "customer_id": cid, "rm_id": rm_id,
                                "status": "delivered", "created_at": iso(created), "delivered_at": iso(created),
                                "approved_by": rm_id, "call_driver": driver, "lang": "th",
                                "lines": [{"id": store.new_id("l"), "section": "discussed", "text": driver,
                                           "sources": [], "origin": "ai", "removed_reason": None}],
                                "signal_ids": sig_ids, "action_item_ids": ai_ids, "products": [], "removed": [],
                                "mandatory": [], "pilot_invites": [], "review_ms": RNG.randint(25, 70) * 1000}
        return sid

    for key, th in THEMES.items():
        rms = [f"rm{i}" for i in RNG.sample(range(4, 41), th["rms"])]
        pool = [c for c in light_ids if store.customers[c]["segment"] == th["segment"]] or light_ids
        custs = RNG.sample(pool, min(th["n"], len(pool)))
        for idx, cid in enumerate(custs):
            if th.get("single_rm_share") and RNG.random() < th["single_rm_share"]:
                rm = rms[0]
            else:
                rm = rms[idx % len(rms)]
            store.customers[cid]["rm_id"] = rm
            # date distribution
            if th.get("spike_today") and idx < th["spike_today"]:
                days = 0
            elif th.get("fixed_days_ago"):
                days = RNG.randint(th["fixed_days_ago"], 13) if RNG.random() < 0.85 else RNG.randint(0, th["fixed_days_ago"] - 1)
            else:
                days = RNG.randint(1 if th.get("spike_today") else 0, 13)
            extra = []
            if th.get("unmet") and RNG.random() < th["unmet_share"]:
                extra.append(th["unmet"])
            add_summary(cid, rm, days, RNG.choice(th["drivers"]), th["signal"][0], th["signal"][1], extra)

    # --- named customers' history ---
    add_summary("c1", "rm1", 8, "Account frozen in error during mule-account checks", "pain_point", "Account frozen without warning",
                action=("Refund ฿350 fee", (t0 - timedelta(days=8)).date().isoformat(), "open"), status_mix=False)
    add_summary("c1", "rm1", 3, "Account frozen again, asked to unfreeze urgently", "family", "Daughter, 17", status_mix=False)
    add_summary("c2", "rm2", 20, "SME owner asked for invoice financing for 60-day buyer terms", "unmet_need",
                "Invoice financing (not offered)", status_mix=False)
    add_summary("c3", "rm3", 30, "Asked about retirement income options", "retirement", "Retiring within 2 years", status_mix=False)

    # --- who-to-call variety for rm1..rm3 books ---
    for rm in ("rm1", "rm2", "rm3"):
        book = [c for c, v in store.customers.items() if v["rm_id"] == rm and c not in ("c1", "c2", "c3") and not v["is_staff"]][:60]
        promises_pool = [("Asked for a card limit review", "Review card limit"),
                         ("Disputed a duplicate card charge", "Resolve duplicate charge dispute"),
                         ("Requested a statement for a visa application", "Send certified bank statement"),
                         ("Asked to update address after moving", "Confirm address update"),
                         ("Asked about a delayed overseas transfer", "Trace overseas transfer"),
                         ("Requested a loan payoff letter", "Issue loan payoff letter"),
                         ("Asked to change the standing order date", "Update standing order date"),
                         ("Reported a lost debit card", "Confirm replacement card delivery")]
        for i, cid in enumerate(book[:8]):  # overdue promises (varied)
            drv, act = promises_pool[i % len(promises_pool)]
            add_summary(cid, rm, RNG.randint(9, 20), drv, "pain_point", drv,
                        action=(act, (t0 - timedelta(days=RNG.randint(1, 5))).date().isoformat(), "open"), status_mix=False)
        for cid in book[8:20]:  # confirmed life events
            ev = RNG.choice([("child_university", "Child starts university next year"), ("retirement", "Retiring within 2 years"),
                             ("baby_marriage", "Expecting a baby"), ("business_expansion", "Opening a second shop"),
                             ("study_abroad", "Son studying in Australia"), ("idle_cash", "Large balance sitting idle")])
            add_summary(cid, rm, RNG.randint(2, 25), f"Mentioned: {ev[1].lower()}", ev[0], ev[1], status_mix=False)
        for cid in book[20:26]:  # recurring issues
            for d in (12, 6, 2):
                add_summary(cid, rm, d, "Mobile app login keeps failing", "pain_point", "App login failure", status_mix=False)
        for cid in book[26:29]:  # hardship (benefit lane)
            add_summary(cid, rm, RNG.randint(1, 10), "Struggling to pay this month's instalment", "money_stress",
                        "Cannot pay instalment this month", status_mix=False)

    # --- propensity priors (product, signal, segment) -> [alpha, beta] ---
    priors = {("EDU-SAVE", "child_university"): (30, 50), ("EDU-LOAN", "child_university"): (8, 60),
              ("SAVE-GOAL", "baby_marriage"): (20, 50), ("HEALTH-INS", "baby_marriage"): (12, 60),
              ("RET-FUND", "retirement"): (18, 40), ("SME-LOAN", "business_expansion"): (15, 45),
              ("FX-ACC", "study_abroad"): (14, 40), ("TRAVEL-INS", "study_abroad"): (6, 50),
              ("TERM-DEP", "idle_cash"): (25, 45), ("EQ-FUND", "idle_cash"): (10, 50),
              ("HARDSHIP", "money_stress"): (40, 20), ("FEE-WAIVE", "money_stress"): (30, 30),
              ("EDU-SAVE", "family"): (20, 40), ("LIFE-INS", "family"): (4, 60)}
    for (pid, sig), (a, b) in priors.items():
        for seg in ("retail", "sme", "wealth"):
            store.propensity[(pid, sig, seg)] = [a, b]

    # --- feedback history: suggestions shown (treatment) vs organic uptake (control) ---
    for cid in RNG.sample(light_ids, 900):
        control = store.in_holdout(cid)
        pid = RNG.choice(["EDU-SAVE", "SAVE-GOAL", "TERM-DEP", "RET-FUND", "SME-LOAN", "HEALTH-INS"])
        took = RNG.random() < (0.17 if control else 0.24)
        store.feedback.append({"id": store.new_id("f"), "customer_id": cid, "product_id": pid, "signal_type": None,
                               "event": "outcome", "converted": took, "group": "control" if control else "treatment",
                               "ts": iso(t0 - timedelta(days=RNG.randint(1, 30)))})
    # complaint/not-interested history for monitors
    for pid in ("EDU-SAVE", "TERM-DEP", "RET-FUND", "HEALTH-INS", "TRAVEL-INS", "SME-LOAN"):
        n_offers = 200
        complaint_rate = 0.14 if pid == "TRAVEL-INS" else RNG.uniform(0.01, 0.04)
        for _ in range(n_offers):
            ev = "complaint" if RNG.random() < complaint_rate else ("not_interested" if RNG.random() < 0.35 else "interested")
            store.feedback.append({"id": store.new_id("f"), "customer_id": RNG.choice(light_ids), "product_id": pid,
                                   "signal_type": None, "event": ev, "ts": iso(t0 - timedelta(days=RNG.randint(1, 14)))})
    # a product fix shipped 7 days ago -> lets the insights layer measure before/after on the fee-refund theme
    store.product_tickets.append({"id": "t0", "title": "Automated fee refunds (shipped)", "keywords": ["refund"],
                                  "status": "fixed", "fixed_at": iso(t0 - timedelta(days=7)), "owner": "Payments product team"})
    store.products["TRAVEL-INS"]["paused"] = True
    store.products["TRAVEL-INS"]["paused_reason"] = "Auto-paused: complaint rate 14% (red > 10%)"

    store.audit("system", "seed", "store", None, inp={"rng": 42}, out={"customers": len(store.customers),
                                                                       "summaries": len(store.summaries)})
    return store
