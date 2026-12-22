"""End-to-end, synthetic records only. Requires Python Playwright and Chromium.

Run python3 tests/browser.py. CHROMIUM can point to an installed browser.
Set TEST_WIDTHS=320,390,430 to run additional viewport sizes.
"""
import functools
import json
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
import threading

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class Journey:
    """One independent browser profile for each viewport."""

    def __init__(self, browser, base, width):
        self.mobile = width <= 760
        self.width = width
        height = 680 if width <= 360 else 844 if self.mobile else 900
        self.context = browser.new_context(
            viewport={"width": width, "height": height},
            timezone_id="Europe/London", locale="en-GB", has_touch=self.mobile,
            is_mobile=self.mobile, reduced_motion="reduce",
        )
        self.errors = []
        self.cancelled = 0
        self.context.on("request", lambda request: self.errors.append("Unexpected request")
                        if not request.url.startswith((base, "blob:", "data:")) else None)
        self.page = self.context.new_page()
        self.page.set_default_timeout(5000)
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.page.on("console", lambda message: self.errors.append(message.text)
                     if message.type == "error" else None)
        self.page.on("dialog", self.handle_dialog)
        self.page.goto(base)
        self.ev = self.page.evaluate
        self.wait("!!navigator.serviceWorker.controller")
        self.find = self.page.locator
        self.press = self.page.keyboard.press

    def wait(self, expression):
        # The application intentionally disallows eval under its CSP.
        for _ in range(100):
            if self.ev(expression):
                return
            self.page.wait_for_timeout(50)
        raise AssertionError((expression, self.errors))

    def handle_dialog(self, dialog):
        # Cancel attempted loss of unsaved edits. Confirm deletion and restore
        # only inside this disposable profile.
        if dialog.message == "Discard unsaved changes?":
            self.cancelled += 1
            dialog.dismiss()
        else:
            dialog.accept()

    def use(self, selector):
        target = self.find(selector + ":visible").first
        if self.mobile:
            target.tap()
        else:
            target.click()

    def act(self, key):
        self.use(f'[data-act="{key}"]')

    def field(self, key, value):
        self.find(f'#sheet [data-f="{key}"]').fill(value)

    def button(self, key):
        self.use(f'#sheet [data-act="{key}"]')

    def nav(self, key):
        self.use(f'[data-tab="{key}"]')
        assert self.ev("ui.tab") == key
        self.check()

    def openlog(self, kind):
        self.press("l")
        self.button("log:" + kind)
        self.check()

    def search(self, term):
        self.press("Control+k")
        self.find("#query").fill(term)
        self.press("Enter")
        self.check()

    def import_file(self, action, data):
        with self.page.expect_file_chooser() as chooser:
            self.act(action)
        chooser.value.set_files({
            "name": "test.json", "mimeType": "application/json",
            "buffer": json.dumps(data).encode(),
        })

    def check(self):
        assert not self.errors, self.errors
        assert not self.ev("storageStatus.error"), self.ev("storageStatus")
        assert self.ev("document.documentElement.scrollWidth<=innerWidth"), "Page overflows"
        assert self.ev("""!draft || (() => {
            const s = document.getElementById("sheet");
            return s.scrollWidth <= s.clientWidth + 1;
        })()"""), "Sheet overflows"
        assert not self.ev("""[...document.querySelectorAll(".screen.active,#sheet")].some(el =>
            /NaN|undefined|Infinity|Invalid Date/.test(el.textContent))"""), "Invalid output"
        missing = self.ev("""[...document.querySelectorAll(".screen.active [data-act],#sheet [data-act]")]
            .map(el=>el.dataset.act).filter(a=>!ACTIONS[a] && !/^(goto|log):/.test(a))""")
        assert not missing, missing

    def capture(self):
        self.nav("today")
        self.search("daily check-in")
        self.field("sleep", "7.5")
        self.use('#sheet [data-k=energy][data-v="4"]')
        self.field("note", "Testing reflection")
        self.press("Escape")
        assert self.cancelled == 1 and self.ev("draft.note") == "Testing reflection"
        self.field("date", self.ev("dayKey(localMidnight(Date.now(),-1))"))
        assert self.cancelled == 2 and self.ev("draft.date===todayIso()")
        self.button("checkin-save")
        assert self.ev("state.checkins[todayIso()].energy===4")

        self.openlog("gym")
        self.use("#sheet [data-act=d-toggle][data-v=legs]")
        self.use('#sheet [data-k=quality][data-v="4"]')
        self.field("notes", "Tempo squat")
        self.button("d-save")
        assert self.ev("state.gym.sessions.length===1")
        self.page.reload()
        self.search("tempo squat")
        self.field("notes", "Change to curls")
        self.button("d-save")
        assert self.ev("state.gym.sessions[0].notes==='Change to curls'")
        self.search("change to curls")
        self.button("d-delete")
        assert not self.ev("state.gym.sessions.length")
        self.act("undo")
        assert self.ev("state.gym.sessions.length===1")
        self.act("log-menu")
        self.button("quick-gym")
        assert self.ev("state.gym.sessions.length===2")
        self.use('#toast [data-act=toast-rate][data-v="3"]')
        assert self.ev("state.gym.sessions.at(-1).quality===3")
        self.press("l")
        self.find("#say").fill("core yesterday, 2 out of 5")
        self.press("Enter")
        assert self.ev("draft.kind==='gym' && draft.quality===2 && draft.date<todayIso()")
        self.press("Escape")
        assert self.ev("state.gym.sessions.length===2 && !draft")

        self.openlog("bjj")
        self.field("minutes", "55")
        self.field("rounds", "3")
        self.button("d-save")
        self.openlog("meeting")
        self.button("meeting-batch")
        self.use('#sheet [data-act=d-step][data-d="1"]')
        self.button("d-save")
        assert self.ev("state.career.meetings.length===2")
        self.openlog("meeting")
        self.use('#sheet [data-act=step-meeting][data-d="-1"]')
        self.press("Escape")
        assert self.ev("state.career.meetings.length===1")

        self.openlog("close")
        self.field("cash", "1234.56")
        self.field("rate", "5")
        self.button("d-save")
        assert self.ev("state.sales.closes[0].earnings===61.73")
        self.openlog("income")
        self.field("sources.base", "2200")
        self.field("sources.commission", "30")
        month = self.find("#sheet [data-f=month]")
        before = month.input_value()
        month.select_option(index=1)
        assert self.cancelled == 3 and month.input_value() == before
        assert self.ev("+draft.sources.base") == 2200
        self.button("d-save")
        assert self.ev("state.money.incomes[0].amount") == 2230
        self.openlog("income")
        month.select_option(index=1)
        assert self.ev("draft.month") != before and self.cancelled == 3
        self.press("Escape")
        for kind, key, label in [
            ("pb", "name", "100m sprint"), ("injury", "name", "Foot"),
            ("win", "title", "Course completed"),
        ]:
            self.openlog(kind)
            self.field(key, label)
            self.button("d-save")
        self.check()

    def training(self):
        self.nav("train")
        titles = self.find(".active .card-title").all_inner_texts()
        assert titles[0] == "What to train next" and titles[-1] == "Session log", titles
        # Scrubbing changes the reading and never the records.
        saved = self.ev("JSON.stringify(state)")
        reading = self.find(".active [data-read]")
        home = reading.inner_text()
        box = self.find(".active .sky").bounding_box()
        self.page.mouse.move(box["x"] + 12, box["y"] + 40)
        self.page.mouse.down()
        self.page.mouse.move(box["x"] + box["width"] / 3, box["y"] + 40, steps=3)
        self.page.mouse.up()
        assert reading.inner_text() != home
        self.act("sky-home")
        assert reading.inner_text() == home
        self.find(".active .sky").focus()
        self.press("ArrowLeft")
        assert self.find(".active .sky").get_attribute("aria-valuetext").startswith("Last week")
        assert self.ev("JSON.stringify(state)") == saved

        self.act("calendar")
        self.use("#sheet [data-act=tc-prev]")
        self.use("#sheet .tc-day:not(.tc-out)")
        day = self.ev("trainingDates.get('train').selected")
        self.use("#sheet [data-act=tc-log][data-kind=gym]")
        assert self.ev("draft.date") == day
        self.press("Escape")
        self.act("resolve-injury")
        self.use('[data-act=rate-physique][data-v="6"]')
        assert self.ev("state.physique.ratings.at(-1).value===6")
        muscle = "[data-act=lab-muscle][data-muscle=legs]"
        pressed = self.find(muscle).get_attribute("aria-pressed")
        self.use(muscle)
        assert self.find(muscle).get_attribute("aria-pressed") != pressed
        self.act("lab-log-gym")
        assert self.ev('draft.kind==="gym" && draft.muscles.includes("legs")') == (pressed == "false")
        self.press("Escape")
        assert self.ev("state.gym.sessions.length===2")

        self.use("[data-seg=train][data-val=bjj]")
        date = self.find("[data-belt]").inner_text()
        slider = self.find("[data-belt-pace]")
        slider.focus()
        self.press("End")
        assert self.find("[data-belt]").inner_text() != date
        self.act("add-inst")
        self.field("name", "Side control")
        self.button("d-save")
        self.act("lab-log-bjj")
        assert self.ev("draft.kind==='bjj' && !draft.notes && +draft.minutes>0")
        self.press("Escape")
        self.act("toggle-inst")
        assert self.ev("state.bjj.instructionals[0].done")
        self.import_file("link-matlog", {
            "sessions": [{"date": self.ev("todayIso()"), "minutes": 55, "spars": 3}],
            "moves": {},
        })
        self.wait("!!state.bjj.matlog")
        assert self.ev("bjjSessionsAll().length") == 1
        self.check()

    def board(self):
        """Log from the week grid, then open the same record from it."""
        self.nav("today")
        count = self.ev("state.career.meetings.length")
        self.use(".pip-line [data-act=quick-meeting]")
        assert self.ev("state.career.meetings.length") == count + 1
        self.act("undo")
        self.use(".cell.done[data-act=edit], .cell.done[data-act=calendar]")
        assert self.ev("['gym','bjj','calendar'].includes(draft.kind)")
        self.press("Escape")
        while self.ev("briefItems.length>1 && briefIndex<briefItems.length-1"):
            self.use('#call [data-dir="1"]')
            self.check()

    def money(self):
        self.nav("money")
        self.use('.active [data-act=receipt-year][data-d="-1"]')
        assert self.ev("ui.receiptYear===new Date().getFullYear()-1")
        self.use('.active [data-act=receipt-year][data-d="1"]')
        self.act("portfolio")
        self.field("value", "2600")
        self.button("d-save")
        save = self.find("[data-save]")
        save.focus()
        for _ in range(4):
            self.press("ArrowRight")
        assert self.ev("state.money.monthlySave===100")
        self.page.reload()
        assert self.ev("state.money.monthlySave===100")
        self.use("[data-seg=money][data-val=sales]")
        sales = self.ev("state.sales.closes")
        self.use(".active .sales-toggle .switch")
        self.page.reload()
        assert not self.ev("state.sales.active")
        assert not self.find("[data-seg=money][data-val=sales]").count()
        # Off means off: no closes in the score, the reviews or the history.
        for kind in ("week", "month", "quarter", "year"):
            self.ev(f"(()=>{{ui.reviewKind='{kind}';goTo('review');}})()")
            assert not self.ev("/\\b(sales|closes?|collected)\\b/i.test(document.querySelector('.screen.active').innerText)"), kind
            self.check()
        assert not self.ev("'sales' in weekScore(weekStartTs()).parts")
        self.nav("money")
        self.use("[data-seg=money][data-val=overview]")
        self.use(".active .sales-toggle .switch")
        assert self.ev("state.sales.closes") == sales
        self.use("[data-seg=money][data-val=sales]")
        self.use("[data-role=closer]")
        self.use('[data-act=sim-step][data-step="1"]')
        self.check()
        saved = self.ev("JSON.stringify(state)")
        for key, panel, value in (("income", "overview", "regular"), ("sales", "sales", "closer")):
            self.use(f"[data-seg=money][data-val={key}]")
            self.check()
            choice = f'.active [data-capital="{panel}"] [data-act=capital-change][data-value="{value}"]'
            self.use(choice)
            assert self.find(choice).get_attribute("aria-pressed") == "true"
        self.use("[data-seg=money][data-val=gartner]")
        assert self.find(".active .tier").count() == 3
        ladder = self.find(".active .ladder")
        ladder.focus()
        self.press("End")
        assert "If you finish on 41" in self.find(".active [data-read]").inner_text()
        assert self.ev("JSON.stringify(state)") == saved, "Scenario mutated records"
        self.check()

        before = self.ev("state.career.meetings.length")
        self.use('.active .meeting-line [data-d="1"]')
        assert self.ev("state.career.meetings.length") == before + 1
        self.act("undo")
        assert self.ev("JSON.stringify(state)") == saved
        self.use('.meeting-card [data-act="log:meeting"]')
        self.use('#sheet [data-act=meeting-year][data-d="1"]')
        self.use("#sheet .month-grid [data-act=choose-month]")
        future = self.ev("draft.month")
        assert self.ev("draft.month>monthKey(Date.now())")
        self.use('#sheet [data-act=step-meeting][data-d="1"]')
        assert self.ev("meetingsInMonth(draft.month)===1")
        self.use('#sheet [data-act=step-meeting][data-d="-1"]')
        assert self.find('#sheet [data-act=step-meeting][data-d="-1"]').is_disabled()
        self.use("#sheet .jump-now")
        assert self.ev("draft.month===monthKey(Date.now())")
        self.button("sheet-close")
        assert self.ev("JSON.stringify(state)") == saved, future
        self.check()

    def horizon(self):
        """The sliders ask a question. Only "Make it my target" changes a record."""
        self.nav("goals")
        self.use("[data-seg=goals][data-val=horizon]")
        saved = self.ev("JSON.stringify(state)")
        pace = self.find("[data-pace=gym]")
        pace.focus()
        self.press("End")
        assert self.ev("ui.pace.gym") == 7
        assert self.find("[data-pace-out=gym]").inner_text() == "7"
        for key in ("bjj", "meetings", "save"):
            self.use(f"[data-act=pace-key][data-key={key}]")
            self.find(f"[data-pace={key}]").focus()
            self.press("ArrowRight")
            self.check()
        assert self.ev("JSON.stringify(state)") == saved
        self.act("pace-reset")
        assert self.ev("ui.pace") is None
        self.use("[data-act=pace-key][data-key=gym]")
        self.find("[data-pace=gym]").focus()
        self.press("End")
        self.act("pace-keep")
        assert self.ev("state.gym.target") == 7
        self.act("undo")
        assert self.ev("JSON.stringify(state)") == saved
        self.use("[data-seg=goals][data-val=wins]")
        self.check()

    def days(self):
        """Every day can be found again: by date, by arrow and on the year map."""
        self.search("yesterday")
        assert self.ev("draft.kind==='day' && draft.date===dayKey(localMidnight(Date.now(),-1))")
        self.use('#sheet [data-act=day-step][data-d="-1"]')
        day = self.ev("draft.date")
        assert day == self.ev("dayKey(localMidnight(Date.now(),-2))")
        self.use("#sheet [data-act=day-log][data-kind=gym]")
        assert self.ev("draft.kind==='gym' && draft.date") == day
        self.press("Escape")
        self.nav("review")
        self.use("[data-seg=review][data-val=year]")
        year_map = self.find(".ymap")
        year_map.focus()
        self.press("Home")
        self.press("ArrowRight")
        assert year_map.get_attribute("data-day").endswith("-01-02") or self.ev("todayIso()").endswith("-01-01")
        self.press("Enter")
        assert self.ev("draft.kind") == "day"
        self.check()
        self.button("day-week")
        assert self.ev("ui.reviewKind") == "week"
        self.check()
        with self.page.expect_download() as image:
            self.act("share-week")
        assert image.value.suggested_filename.startswith("week-")

    def totals(self):
        """The four boxes on Today follow the week, the month or the year."""
        self.nav("today")
        saved = self.ev("JSON.stringify(state)")
        for kind in ("week", "month", "year"):
            self.use(f"[data-seg=totals][data-val={kind}]")
            assert self.find(".totals .year-tiles > div").count() == 4
            self.check()
        self.use("[data-seg=totals][data-val=month]")
        self.page.reload()
        assert self.ev("ui.totals") == "month"
        self.act("totals-open")
        assert self.ev("ui.tab+ui.reviewKind") == "reviewmonth"
        assert self.ev("JSON.stringify(state)") == saved
        self.nav("today")
        self.use("[data-seg=totals][data-val=year]")
        assert self.find(".today-hero .sky-axis .end").inner_text() == "Now"

    def arrange(self):
        self.nav("today")
        self.act("arrange")
        self.check()
        self.use("#sheet [data-act=arrange-move][data-id=lately][data-d=\"-1\"]")
        self.use("#sheet [data-act=arrange-show]")
        layout = self.ev("state.settings.today")
        assert layout["order"].index("lately") == 2 and len(layout["hidden"]) == 1, layout
        self.button("sheet-close")
        self.page.reload()
        assert self.ev("state.settings.today") == layout
        self.check()
        self.ev("(()=>{delete state.settings.today;saveState();render();})()")

    def goals(self):
        self.nav("goals")
        self.use("[data-seg=goals][data-val=goals]")
        self.act("goal-add")
        self.field("name", "Build consistency")
        self.find("#sheet [data-f=metric]").select_option("gym")
        self.field("target", "8")
        self.check()
        self.button("goal-save")
        result = "outcomeFacts(state.legacy.items.find(g=>g.outcome?.metric==='gym').outcome).current"
        assert self.ev(result) == 2
        self.press("l")
        self.button("quick-gym")
        assert self.ev(result) == 3
        self.act("undo")
        assert self.ev(result) == 2
        self.search("Build consistency")
        self.field("target", "2")
        self.button("goal-save")
        assert self.ev("state.legacy.items[0].outcome.target") == 2
        self.act("goal-toggle")
        assert self.ev("state.legacy.items[0].done")
        self.act("goal-add")
        self.field("name", "Read books")
        self.find("#sheet [data-f=metric]").select_option("manual")
        self.field("target", "6")
        self.field("unit", "books")
        self.field("current", "2")
        self.button("goal-save")
        self.act("goal-update")
        self.field("current", "3")
        self.button("goal-save")
        assert self.ev("outcomeFacts(state.legacy.items.find(g=>g.outcome?.metric==='manual').outcome).current===3")
        self.act("goal-add")
        self.field("name", "First £10k month")
        self.button("goal-save")
        self.act("connect")
        self.check()
        self.button("connect-save")
        assert self.ev("state.legacy.items.at(-1).outcome.metric") == "income"
        self.check()

    def year(self):
        self.nav("review")
        self.use("[data-seg=review][data-val=year]")
        self.check()
        saved = self.ev("JSON.stringify(state)")
        self.act("story")
        slides = self.ev("story.slides.length")
        for i in range(slides):
            assert self.ev("story.at") == i
            assert not self.ev("/NaN|undefined|Infinity/.test(document.getElementById('story').textContent)")
            assert self.ev("document.getElementById('story').scrollWidth<=innerWidth"), "Story overflows"
            if i < slides - 1:
                self.press("ArrowRight")
        with self.page.expect_download() as image:
            self.use("#story [data-act=share-year]")
        assert image.value.suggested_filename.endswith(".png")
        assert self.ev("JSON.stringify(state)") == saved
        self.use("#story [data-act=story-plan]")
        self.use('#sheet [data-act=plan-step][data-key=gym][data-d="1"]')
        target = self.ev("draft.plan.gym")
        self.check()
        self.button("plan-save")
        self.page.reload()
        assert self.ev(f"Object.values(state.plans)[0].gym==={target}")
        self.nav("review")

    def review(self):
        self.nav("today")
        self.act("more")
        self.button("debrief")
        self.check()
        assert "Testing reflection" in self.find("#sheet").inner_text()
        self.use('#sheet [data-act=debrief][data-shift="-1"]')
        assert self.ev("draft.date===dayKey(localMidnight(Date.now(),-1))")
        self.button("debrief-check")
        self.field("sleep", "8")
        self.button("checkin-save")
        assert self.ev("state.checkins[dayKey(localMidnight(Date.now(),-1))].sleep") == 8

        self.nav("review")
        self.use("[data-seg=review][data-val=week]")
        self.use('.patterns [data-area=bjj]')
        assert 'BJJ' in self.find('.patterns [data-patterns]').inner_text()
        if self.ev("ui.reviewAnchor<weekStartTs()"):
            self.use('.read-step [data-dir="1"]')
        self.act("experiment")
        self.field("cue", "Phone charges outside bedroom")
        self.check()
        self.button("experiment-start")
        assert self.ev("refActive().start===dayKey(localMidnight(Date.now(),1))")
        self.page.reload()
        assert self.ev("refActive().cue") == "Phone charges outside bedroom"
        self.act("experiment")
        self.button("experiment-end")
        assert self.ev("!refActive()")
        if self.ev("!!draft"):
            self.press("Escape")
        if self.ev("ui.reviewAnchor<weekStartTs()"):
            self.use('.read-step [data-dir="1"]')
        self.use(".active .cta [data-act=review][data-ws]")
        self.use('#sheet [data-act=rv-step][data-d="1"]')
        self.field("win", "First swim")
        self.field("lesson", "Sleep matters")
        self.use('#sheet [data-act=rv-step][data-d="1"]')
        self.field("focus", "Steady recovery")
        self.button("rv-save")
        assert self.ev("Object.values(state.reviews)[0].next.focus") == "Steady recovery"
        for key in ("week", "month", "quarter"):
            self.use(f"[data-seg=review][data-val={key}]")
            self.check()
            self.use('[data-act=period][data-dir="-1"]')
            self.check()
            self.use('[data-act=period][data-dir="1"]')
        self.check()

    def recovery(self, folder):
        self.nav("today")
        self.search("Settings")
        theme = self.find('[data-set="settings.theme"]')
        for value in ("dark", "light"):
            theme.select_option(value)
            assert self.ev("document.documentElement.dataset.theme") == value
            self.check()
        expected = self.ev("state")
        with self.page.expect_download() as export:
            self.button("backup")
        copy = Path(folder) / "save.json"
        export.value.save_as(copy)
        restored = json.loads(copy.read_text())
        assert restored == expected
        self.press("Escape")
        self.act("log-menu")
        self.button("quick-meeting")
        changed = self.ev("state")
        assert len(changed["career"]["meetings"]) == len(restored["career"]["meetings"]) + 1

        self.search("Backups")
        self.import_file("restore", {"gym": {"sessions": "corrupt"}})
        self.find("#toast.show").wait_for()
        assert self.ev("state") == changed
        self.import_file("restore", restored)
        self.wait("!draft")
        assert self.ev("state") == restored
        self.search("Backups")
        self.button("recover")
        assert self.ev("state") == changed
        self.context.set_offline(True)
        self.page.reload()
        assert self.ev("state") == changed
        for key in ("today", "goals", "review", "train", "money"):
            self.nav(key)

    def run(self, folder):
        try:
            self.check()
            assert self.ev("isEmptyState()")
            self.capture()
            self.board()
            self.training()
            self.money()
            self.goals()
            self.horizon()
            self.review()
            self.year()
            self.days()
            self.arrange()
            self.totals()
            self.recovery(folder)
            print(f"{self.width}px · interaction, integrity and offline reload passed")
        except Exception:
            print(f"{self.width}px · {self.page.title()} · {self.errors}")
            raise
        finally:
            self.context.close()


if __name__ == "__main__":
    with TemporaryDirectory() as folder, sync_playwright() as playwright:
        # Serve the app shell alone. Never make Git history or test downloads public.
        root = Path(folder) / "app"
        root.mkdir()
        for name in ("index.html", "sw.js", "manifest.webmanifest"):
            shutil.copy2(ROOT / name, root / name)
        for name in ("assets", "css", "icons", "js"):
            shutil.copytree(ROOT / name, root / name)
        serve = functools.partial(Quiet, directory=str(root))
        with ThreadingHTTPServer(("127.0.0.1", 0), serve) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            chromium = os.getenv("CHROMIUM", shutil.which("chromium"))
            browser = playwright.chromium.launch(executable_path=chromium)
            try:
                base = f"http://127.0.0.1:{server.server_port}/"
                for width in os.getenv("TEST_WIDTHS", "390,320").split(","):
                    Journey(browser, base, int(width)).run(folder)
            finally:
                browser.close()
                server.shutdown()
