"""Runs a bot against a small stand-in for the Orbyte bot gateway."""
import asyncio
import json
import os
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import orbyte


class Gateway(BaseHTTPRequestHandler):
    events, sent, commands, polls = [], [], [], 0

    def log_message(self, *_):
        pass

    def reply(self, body, status=200):
        raw = json.dumps(body).encode()
        self.send_response(status); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(raw))); self.end_headers(); self.wfile.write(raw)

    def body(self):
        return json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")

    def do_GET(self):
        if self.headers.get("Authorization") != "Bot good":
            return self.reply({"error": "Invalid bot token"}, 401)
        path, _, query = self.path.partition("?")
        if path.endswith("/bootstrap"):
            return self.reply({"bot": {"id": "b1", "bot_user_id": "ub", "name": "Tester"}, "servers": [{"id": "s1", "name": "Lounge"}], "channels": [{"id": "c1", "server_id": "s1", "name": "general", "type": "text"}], "roles": []})
        if path.endswith("/events"):
            Gateway.polls += 1
            after = int(query.split("after=")[1].split("&")[0]); time.sleep(.02)
            return self.reply({"events": [e for e in Gateway.events if e["id"] > after and (Gateway.sent or not e.get("later"))], "cursor": after})
        self.reply({"error": "Not found"}, 404)

    def do_PUT(self):
        Gateway.commands = self.body()["commands"]; self.reply({"ok": True})

    def do_POST(self):
        data = self.body(); Gateway.sent.append(data); self.reply({"message": {"id": f"m{len(Gateway.sent)}", "channel_id": "c1", "server_id": "s1", "content": data.get("content"), "author": {"id": "ub"}}})


def command(number, name, args="", author="u1"):
    return {"id": number, "type": "command", "payload": {"command": name, "args": args, "server_id": "s1", "channel_id": "c1", "message_id": f"x{number}", "author": {"id": author, "username": author}}}


def message(number, text, author="u1"):
    return {"id": number, "type": "message_create", "payload": {"message": {"id": f"x{number}", "server_id": "s1", "channel_id": "c1", "content": text, "author": {"id": author, "username": author}}}}


class BotTest(unittest.TestCase):
    def setUp(self):
        Gateway.events, Gateway.sent, Gateway.commands, Gateway.polls = [], [], [], 0
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Gateway); threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.folder = tempfile.TemporaryDirectory()
        self.bot = orbyte.Bot(api_base=f"http://127.0.0.1:{self.server.server_port}", poll_interval=.5, cursor_path=os.path.join(self.folder.name, "cursor"))

    def tearDown(self):
        self.server.shutdown(); self.server.server_close(); self.folder.cleanup()

    def play(self, seconds=1.2, token="good"):
        async def main():
            task = asyncio.ensure_future(self.bot.start(token))
            done, _ = await asyncio.wait([task], timeout=seconds)
            if done:
                task.result()
            await self.bot.close(); await asyncio.wait([task], timeout=3)
        asyncio.run(main())

    def texts(self):
        return [item["content"] for item in Gateway.sent]

    def test_commands_arguments_and_registration(self):
        @self.bot.command(description="Adds", aliases=["sum"])
        async def add(ctx, a: int, b: int = 1):
            await ctx.reply(str(a + b))
        Gateway.events = [command(1, "add", "2 3"), command(2, "sum", "5"), command(3, "add", "x")]
        self.play()
        self.assertEqual(sorted(self.texts())[:2], ["5", "6"]); self.assertEqual(len(Gateway.sent), 3)
        self.assertEqual([c["name"] for c in Gateway.commands], ["add", "sum"])

    def test_wait_for_does_not_block_other_events(self):
        @self.bot.command()
        async def ask(ctx):
            await ctx.send("name?")
            answer = await self.bot.wait_for("message", check=lambda m: m.author == ctx.author, timeout=1)
            await ctx.send("hi " + answer.content)
        Gateway.events = [command(1, "ask"), {**message(2, "nope", "u2"), "later": True}, {**message(3, "Kyr"), "later": True}]
        self.play(2); self.assertEqual(self.texts(), ["name?", "hi Kyr"])

    def test_cooldown_and_checks(self):
        @self.bot.command()
        @orbyte.cooldown(1, per=60)
        async def once(ctx):
            await ctx.send("ran")

        @self.bot.command()
        @orbyte.dm_only()
        async def secret(ctx):
            await ctx.send("leaked")
        Gateway.events = [command(1, "once"), command(2, "once"), command(3, "once", author="u2"), command(4, "secret")]
        self.play(); texts = self.texts()
        self.assertEqual(texts.count("ran"), 2); self.assertTrue(any("Slow down" in t for t in texts)); self.assertNotIn("leaked", texts)

    def test_loop_help_and_errors(self):
        ticks, seen = [], []

        @self.bot.loop(seconds=.2)
        async def tick():
            ticks.append(1)

        @self.bot.event
        async def on_command_error(ctx, error):
            seen.append(type(error).__name__)

        @self.bot.command()
        async def bad(ctx):
            raise RuntimeError("no")
        self.bot.add_help_command(); Gateway.events = [command(1, "bad"), command(2, "help")]
        self.play(); self.assertGreater(len(ticks), 3); self.assertEqual(seen, ["RuntimeError"]); self.assertIn("!bad", self.texts()[0])

    def test_wrong_or_missing_token(self):
        with self.assertRaises(orbyte.Unauthorized):
            self.play(token="bad")
        os.environ.pop("ORBYTE_BOT_TOKEN", None)
        with self.assertRaises(ValueError):
            asyncio.run(self.bot.start())

    def test_remembers_what_it_handled(self):
        @self.bot.command()
        async def hi(ctx):
            await ctx.send("hi")
        Gateway.events = [command(7, "hi")]; self.play(.8)
        with open(self.bot.cursor_path) as file:
            self.assertEqual(file.read(), "7")


if __name__ == "__main__":
    unittest.main()
