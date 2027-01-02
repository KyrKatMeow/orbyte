"""python -m orbyte new my-bot"""
import argparse
import os
import sys
from pathlib import Path

from . import __version__

BOT = '''import orbyte

bot = orbyte.Bot(command_prefix="!"{beta})
bot.add_help_command()


@bot.event
async def on_ready():
    print(f"{{bot.user}} is online in {{len(bot.servers)}} servers")


@bot.command(description="Replies with Pong!")
async def ping(ctx):
    await ctx.reply("Pong!")


bot.run()  # reads ORBYTE_BOT_TOKEN
'''


def main() -> int:
    parser = argparse.ArgumentParser(prog="orbyte", description="Tools for Orbyte bots")
    parser.add_argument("--version", action="version", version=f"orbyte {__version__}")
    commands = parser.add_subparsers(dest="command", required=True)
    new = commands.add_parser("new", help="start a bot in a new folder")
    new.add_argument("folder")
    new.add_argument("--beta", action="store_true", help="connect to beta.orbyte.fun instead of orbyte.fun")
    options = parser.parse_args()
    folder = Path(options.folder)
    if folder.exists():
        print(f"{folder} already exists.", file=sys.stderr)
        return 1
    folder.mkdir(parents=True)
    (folder / "bot.py").write_text(BOT.format(beta=", beta=True" if options.beta else ""), encoding="utf-8")
    (folder / ".gitignore").write_text(".orbyte_cursor_*.txt\n.env\n__pycache__/\n", encoding="utf-8")
    setter = "set ORBYTE_BOT_TOKEN=your-token" if os.name == "nt" else "export ORBYTE_BOT_TOKEN='your-token'"
    print(f"Created {folder}/bot.py\n\nNext:\n  cd {folder}\n  {setter}\n  python bot.py")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
