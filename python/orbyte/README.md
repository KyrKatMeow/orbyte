# orbyte

Build bots for Orbyte in Python. Works like discord.py, needs Python 3.9 or newer and nothing else.

```sh
pip install https://orbyte.fun/assets/python/orbyte-2.1.0-py3-none-any.whl
```

## Start a bot

1. In Orbyte, open **Settings > Developer Portal**, create a Python bot and copy its token.
2. Run:

```sh
python -m orbyte new my-bot      # add --beta for beta.orbyte.fun
cd my-bot
export ORBYTE_BOT_TOKEN='your-token'
python bot.py
```

Keep the token out of your code and out of Git. If it gets out, reset it in the Developer Portal.

## Commands

Every command works with the prefix (`!roll 2 6`) and as a slash command (`/roll 2 6`).

```python
import asyncio, random
import orbyte

bot = orbyte.Bot(command_prefix="!")

@bot.command(description="Roll dice")
@orbyte.cooldown(3, per=10)
async def roll(ctx, count: int = 1, sides: int = 6):
    await ctx.reply(", ".join(str(random.randint(1, sides)) for _ in range(min(count, 20))))

@bot.command(description="Say something as the bot")
@orbyte.has_role("Moderator")
async def say(ctx, *, text):
    await ctx.send(text)

@bot.command(description="Guess a number")
async def guess(ctx):
    answer = random.randint(1, 10)
    await ctx.reply("I picked a number from 1 to 10. Your guess?")
    try:
        reply = await bot.wait_for("message", check=lambda m: m.author == ctx.author and m.channel == ctx.channel, timeout=30)
    except asyncio.TimeoutError:
        return await ctx.send(f"Too slow. It was {answer}.")
    await ctx.send("Correct!" if reply.content.strip() == str(answer) else f"No, it was {answer}.")

bot.run()
```

Checks go below `@bot.command()`: `cooldown(uses, per)`, `has_role(*names)`, `server_only()`, `dm_only()` and your own with `check(function)`.

## Events

```python
@bot.event
async def on_member_join(member):
    print(member, "joined")

@bot.event
async def on_command_error(ctx, error):
    await ctx.reply(str(error))
```

`on_ready`, `on_message`, `on_message_edit`, `on_message_delete`, `on_reaction_add`, `on_reaction_remove`, `on_member_join`, `on_member_remove`, `on_channel_create`, `on_channel_update`, `on_channel_delete`, `on_button_click`, `on_command`, `on_command_completion`, `on_command_error`, `on_error`, `on_disconnect`, `on_resumed`.

## Buttons, files and timers

```python
async def clicked(ctx):
    await ctx.send("You clicked it")

@bot.command()
async def button(ctx):
    message = await ctx.send("Press it")
    await message.add_button(orbyte.Button(title="Press", color=orbyte.colors.green, on_click=clicked))

@bot.command()
async def report(ctx):
    await ctx.send("Here it is", files=["report.pdf"])

@bot.loop(minutes=30)
async def tidy():
    ...
```

## Release

```sh
python -m build                  # makes dist/
python -m unittest discover tests
python -m twine upload dist/*    # publishes to PyPI, so that "pip install orbyte" works
```
