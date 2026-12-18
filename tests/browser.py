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
        titles = self.find('.active .card-title').all_inner_texts()
        assert titles[-1] == 'Session log' and titles.index('Physique') < titles.index('Personal bests')
        assert titles.index('Injuries') < titles.index('Session log')
        self.use('.active [data-act=tc-jump]')
        assert self.ev("document.activeElement.matches('.tc-day') && document.activeElement.getBoundingClientRect().top<innerHeight")
        self.use('.active [data-act=tc-prev]')
        self.use('.active .tc-day:not(.tc-out)')
        day = self.ev("trainingDates.get('train').selected")
        self.use('.active [data-act=tc-log][data-kind=gym]')
        assert self.ev('draft.date')==day
        self.press('Escape')
        self.use('.active [data-act=tc-today]')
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

    def money(self):
        self.nav("money")
        self.use('.active [data-act=receipt-year][data-d="-1"]')
        assert self.ev("ui.receiptYear===new Date().getFullYear()-1")
        self.use('.active [data-act=receipt-year][data-d="1"]')
        sales=self.ev('state.sales.closes')
        self.use('.active .sales-toggle .switch')
        self.page.reload()
        assert not self.ev('state.sales.active')
        assert not self.find('[data-seg=money][data-val=sales]').count()
        self.use('.active .sales-toggle .switch')
        assert self.ev('state.sales.closes')==sales
        self.use("[data-role=closer]")
        self.use('[data-act=sim-step][data-step="1"]')
        self.act("portfolio")
        self.field("value", "2600")
        self.button("d-save")
        self.check()
        saved = self.ev("JSON.stringify(state)")
        for key in ("overview", "income", "sales", "gartner"):
            self.use(f"[data-seg=money][data-val={key}]")
            self.check()
            panel = f'.active [data-capital="{key}"]'
            assert self.find(panel).is_visible(), key
            if key == "gartner":
                assert not self.find('[data-act=capital-leave]').count()
                assert self.find('.active .tier').count() == 3
                box = self.find(".active [data-sim-result]")
                before = box.inner_text()
                self.use('[data-act=sim-step][data-step="1"]')
                assert box.inner_text() != before
            else:
                value = {"overview": "regular", "income": "1", "sales": "closer"}[key]
                choice = panel + f' [data-act=capital-change][data-value="{value}"]'
                self.use(choice)
                assert self.find(choice).get_attribute("aria-pressed") == "true"
            assert self.ev("JSON.stringify(state)") == saved, "Scenario mutated records"
            self.check()

        self.use('.active .meeting-line [data-d="1"]')
        assert self.ev('state.career.meetings.length===2')
        self.act('undo')
        assert self.ev('JSON.stringify(state)')==saved
        self.use('.meeting-card [data-act="log:meeting"]')
        self.use('#sheet [data-act=meeting-year][data-d="1"]')
        self.use('#sheet .month-grid [data-act=choose-month]')
        future = self.ev('draft.month')
        assert self.ev("draft.month>monthKey(Date.now())")
        self.use('#sheet [data-act=step-meeting][data-d="1"]')
        assert self.ev("meetingsInMonth(draft.month)===1 && gartnerNow().count===1")
        self.use('#sheet [data-act=step-meeting][data-d="-1"]')
        assert self.find('#sheet [data-act=step-meeting][data-d="-1"]').is_disabled()
        self.use('#sheet .jump-now')
        assert self.ev("draft.month===monthKey(Date.now())")
        self.button('sheet-close')
        assert self.ev('JSON.stringify(state)')==saved, future
        self.check()

    def goals(self):
        self.nav("goals")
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
        self.check()

    def review(self):
        self.nav("today")
        self.act("debrief")
        self.check()
        assert "Testing reflection" in self.find("#sheet").inner_text()
        self.use('#sheet [data-act=debrief][data-shift="-1"]')
        assert self.ev("draft.date===dayKey(localMidnight(Date.now(),-1))")
        self.button("debrief-check")
        self.field("sleep", "8")
        self.button("checkin-save")
        assert self.ev("state.checkins[dayKey(localMidnight(Date.now(),-1))].sleep") == 8

        self.nav("review")
        self.use('.patterns [data-area=bjj]')
        assert 'BJJ' in self.find('.patterns [data-patterns]').inner_text()
        self.use('.active [data-calendar=review] [data-act=tc-prev]')
        self.use('.active [data-act=tc-today]')
        if self.ev("ui.reviewAnchor<weekStartTs()"):
            self.use('.period-nav [data-dir="1"]')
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
            self.use('.period-nav [data-dir="1"]')
        self.use(".active [data-act=review][data-ws]")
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
            self.training()
            self.money()
            self.goals()
            self.review()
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
