"""Build bots for Orbyte.

    import orbyte

    bot = orbyte.Bot(command_prefix="!")

    @bot.command(description="Replies with Pong!")
    async def ping(ctx):
        await ctx.reply("Pong!")

    bot.run()  # reads ORBYTE_BOT_TOKEN
"""
from ._core import *  # noqa: F401,F403
from ._core import __all__ as _names, __version__

__all__ = [*_names, "__version__"]
